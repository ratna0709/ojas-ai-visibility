/** The plan of a run: its tasks and saved projection, the client's own pages, and what later checks measured. */
import { pageFeatures } from "@/domain/analysis/page-features";
import { answered } from "@/domain/analytics/analytics";
import { wilson } from "@/domain/analytics/stats";
import { SCENARIOS, TASK_STATUSES, type Plan, type PlanTask, type SavedProjection, type ScenarioName, type TaskStatus } from "@/domain/plan/types";
import { SOURCE_TYPES, type Run, type SourceType } from "@/domain/types";
import { config } from "@/server/config";
import { pageCheckOn } from "@/server/pages/check-citations";
import { checkPage } from "@/server/pages/page-checker";
import { requireRun, setDemoPlan, store } from "@/server/storage";
import { ValidationError } from "./run-service";

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const isType = (v: unknown): v is SourceType => (SOURCE_TYPES as readonly string[]).includes(v as string);
const unit = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null);

function cleanPlan(input: Partial<Plan>): Plan {
  if (!Array.isArray(input.tasks)) throw new ValidationError("A plan needs a list of tasks.");
  if (input.tasks.length > 200) throw new ValidationError("A plan holds at most 200 tasks.");
  const seen = new Set<string>();
  const tasks: PlanTask[] = input.tasks.map((t) => {
    const title = text(t?.title, 200);
    if (!title) throw new ValidationError("Every task needs a title.");
    if (!isType(t.type)) throw new ValidationError(`"${title}" has an unknown website type.`);
    let id = text(t.id, 40) || `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    while (seen.has(id)) id += "x";
    seen.add(id);
    const url = text(t.url, 500);
    return {
      id,
      title,
      owner: text(t.owner, 60),
      status: TASK_STATUSES.includes(t.status as TaskStatus) ? t.status : "To do",
      kpi: text(t.kpi, 300),
      type: t.type,
      ...(url ? { url } : {}),
      createdAt: Number.isNaN(Date.parse(String(t.createdAt))) ? new Date().toISOString() : String(t.createdAt),
    };
  });
  let projection: SavedProjection | undefined;
  const p = input.projection;
  if (p) {
    const conversion = unit(p.conversion);
    const baseline = unit(p.baseline);
    const projected = unit(p.projected);
    if (!SCENARIOS.includes(p.scenario as ScenarioName) || conversion === null || baseline === null || projected === null) throw new ValidationError("The saved projection is not valid.");
    const actions: Partial<Record<SourceType, number>> = {};
    for (const [k, v] of Object.entries(p.actions ?? {})) if (isType(k) && typeof v === "number" && v >= 0 && v <= 10) actions[k] = Math.round(v);
    projection = { scenario: p.scenario, actions, conversion, baseline, projected, savedAt: Number.isNaN(Date.parse(String(p.savedAt))) ? new Date().toISOString() : String(p.savedAt) };
  }
  return { tasks, ...(projection ? { projection } : {}) };
}

export async function savePlan(runId: string, input: Partial<Plan>) {
  const run = await requireRun(runId);
  const plan = cleanPlan(input ?? {});
  // The demo run is rebuilt on restart: its plan lives in memory only.
  if (run.isDemo) return setDemoPlan(plan);
  return store.updateRun(runId, (r) => void (r.plan = plan));
}

/** What the client's own pages are built like: its home page plus any of its pages the answers cite. */
async function clientPages(run: Run) {
  const client = run.setup.brands.find((b) => b.role === "client");
  if (!client) return { features: null, pages: [] as string[] };
  const features = new Set<string>();
  const pages = new Set<string>();
  for (const r of await store.listResponses(run.id))
    for (const c of r.citations)
      if (c.features && (c.domain === client.domain || c.domain.endsWith("." + client.domain))) {
        c.features.forEach((f) => features.add(f));
        pages.add(c.url);
      }
  if (!run.isDemo && config.mode === "live" && pageCheckOn() && client.domain) {
    const home = await checkPage(`https://${client.domain}`).catch(() => null);
    if (home?.readable) {
      pageFeatures(home, run.setup.brands).forEach((f) => features.add(f));
      pages.add(home.url);
    }
  }
  return { features: pages.size ? [...features] : null, pages: [...pages] };
}

/** The client's mention rate in each later check of the same project. */
async function laterChecks(run: Run) {
  if (!run.projectId) return [];
  const later = (await store.listRuns({ projectId: run.projectId, status: "complete" })).filter((r) => (r.checkNo ?? 0) > (run.checkNo ?? 0)).sort((a, b) => (a.checkNo ?? 0) - (b.checkNo ?? 0));
  return Promise.all(
    later.map(async (r) => {
      const ans = answered(await store.listResponses(r.id));
      return { runId: r.id, checkNo: r.checkNo, at: r.completedAt ?? r.createdAt, rate: wilson(ans.filter((x) => x.clientMentioned).length, ans.length) };
    }),
  );
}

export async function planView(runId: string) {
  const run = await requireRun(runId);
  const [client, actual] = await Promise.all([clientPages(run), laterChecks(run)]);
  return { plan: run.plan ?? { tasks: [] }, client, actual };
}
export type PlanView = Awaited<ReturnType<typeof planView>>;
