/**
 * Use cases for projects: create and edit, start a check (manual or scheduled), and build
 * trends across checks.
 */
import { brandMetrics } from "@/domain/analytics/brand-metrics";
import { dashboard } from "@/domain/analytics/dashboard";
import { clearlyDifferent } from "@/domain/analytics/stats";
import { nextDue, type CustomPrompt, type Project, type Schedule } from "@/domain/projects/types";
import { newSeed } from "@/domain/prompts/engine";
import { checkCustom, customToPrompts, fillSlots, MAX_PROMPTS, numberPrompts, patternsOf, slotsFor, type Topic } from "@/domain/prompts/prompt-set";
import { MANUAL_PLATFORMS, type Brand, type Platform, type Prompt, type ResearchSetup, type Response, type Run } from "@/domain/types";
import { config } from "@/server/config";
import { enqueueRun } from "@/server/queue/job-queue";
import { NotFound, store } from "@/server/storage";
import { cleanPalette, type Palette } from "@/domain/prompts/ecosystem";
import { PLATFORM_INFO } from "@/domain/platforms";
import { aiWording, ecoInput, newRunId, validateSetup, ValidationError } from "./run-service";

export interface ProjectInput {
  name: string;
  market: string;
  platforms: Platform[];
  brands: Brand[];
  topics: Topic[];
  /** One keyword -> 25 template prompts (the recommended setup). */
  keyword?: string;
  /** Edited palette; omitted on create, a free AI drafts it. */
  palette?: Palette;
  /** Own prompts; `id` only for ones already saved (keeps their trend line). */
  customPrompts?: (Omit<CustomPrompt, "id"> & { id?: string })[];
  attributes?: string[];
  schedule?: Schedule;
  wording?: "bank" | "ai";
}

function check(input: ProjectInput) {
  if (!input.name?.trim()) throw new ValidationError("A project name is required");
  // Platforms no longer offered are dropped quietly, so older projects still save.
  if (input.platforms) input.platforms = input.platforms.filter((pl) => !PLATFORM_INFO[pl]?.retired);
  validateSetup({ platforms: input.platforms, brands: input.brands });
  if (!input.keyword?.trim() && !input.topics?.length && !input.customPrompts?.length) throw new ValidationError("Add a keyword or one own prompt");
  let slots;
  try {
    slots = input.keyword?.trim() ? new Array(25) : slotsFor(input.topics ?? []);
  } catch (e) {
    throw new ValidationError((e as Error).message);
  }
  const issues = checkCustom((input.customPrompts ?? []) as CustomPrompt[], slots.length);
  if (issues.length) throw new ValidationError(issues.join(" "));
  return slots;
}

/** Give new own prompts a stable id (kept across edits, so their trend line continues). */
function withIds(list: ProjectInput["customPrompts"], existing: CustomPrompt[] = []): CustomPrompt[] {
  const used = new Set(existing.map((c) => c.id));
  return (list ?? []).map((c) => {
    if (c.id && used.has(c.id)) return { ...c, id: c.id, text: c.text.trim() };
    const prior = existing.find((e) => e.text.trim().toLowerCase() === c.text.trim().toLowerCase());
    if (prior) return { ...c, id: prior.id, text: c.text.trim() };
    let id: string;
    do id = Math.random().toString(36).slice(2, 8);
    while (used.has(id));
    used.add(id);
    return { ...c, id, text: c.text.trim() };
  });
}

export async function requireProject(id: string) {
  const p = await store.getProject(id);
  if (!p) throw new NotFound(`Project ${id}`);
  return p;
}

/** Setup-shaped input for the ecosystem helpers. */
const ecoFor = (p: { keyword?: string; market: string; brands: Brand[] }) =>
  ecoInput({ name: "", keywords: [p.keyword ?? ""], attributes: [], market: p.market, platforms: [], brands: p.brands });

/** The palette for a keyword project: an edited one if given, else one free AI call (generic if none). */
async function paletteFor(input: { keyword?: string; market: string; brands: Brand[]; palette?: Palette }, current?: Palette) {
  if (!input.keyword?.trim()) return undefined;
  if (input.palette) return cleanPalette(input.palette, ecoFor(input), "edited");
  if (current) return current;
  return (await (await import("@/server/llm/palette")).draftPalette(ecoFor(input))).palette;
}

export async function createProject(input: ProjectInput) {
  check(input);
  const palette = await paletteFor(input);
  const now = new Date();
  const schedule = input.schedule ?? "weekly";
  const project: Project = {
    id: `prj-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    createdAt: now.toISOString(),
    market: input.market,
    platforms: input.platforms,
    brands: input.brands,
    topics: input.keyword?.trim() ? [] : input.topics ?? [],
    keyword: input.keyword?.trim() || undefined,
    palette,
    ecoSeed: palette ? newSeed() : undefined,
    customPrompts: withIds(input.customPrompts),
    attributes: input.attributes ?? [],
    schedule,
    wording: input.wording ?? "bank",
    nextCheckAt: undefined, // the first check is started explicitly; the schedule follows it
    checks: 0,
  };
  return store.saveProject(project);
}

export async function updateProject(id: string, patch: Partial<ProjectInput> & { paused?: boolean }) {
  const p = await requireProject(id);
  const next: Project = { ...p, ...patch, name: patch.name?.trim() || p.name, customPrompts: patch.customPrompts ? withIds(patch.customPrompts, p.customPrompts) : p.customPrompts };
  check(next);
  // New keyword: draft a new palette; an edited palette replaces the stored one.
  const keywordChanged = (patch.keyword?.trim() || undefined) !== p.keyword && patch.keyword !== undefined;
  if (next.keyword) {
    next.palette = await paletteFor({ ...next, palette: patch.palette }, keywordChanged ? undefined : p.palette);
    if (keywordChanged || patch.palette) next.ecoSeed = newSeed();
    next.topics = [];
  }
  if (patch.schedule && patch.schedule !== p.schedule) next.nextCheckAt = nextDue(patch.schedule, new Date(p.lastCheckAt ?? Date.now()));
  return store.saveProject(next);
}

export async function removeProject(id: string, withChecks = false) {
  if (withChecks) for (const r of await store.listRuns({ projectId: id })) await store.deleteRun(r.id);
  await store.deleteProject(id);
}

/** Preview: how many prompts the topics make, without saving. */
export function previewSlots(topics: Topic[]) {
  try {
    const slots = slotsFor(topics);
    return { count: slots.length, max: MAX_PROMPTS, ok: true as const };
  } catch (e) {
    return { count: 0, max: MAX_PROMPTS, ok: false as const, error: (e as Error).message };
  }
}

/**
 * Start a check: fresh wording for every slot (new seed, and a different pattern from the
 * previous check where possible), then queue collection straight away. Prompts are
 * approved by the project's settings, so no review step blocks a scheduled check.
 */
export async function startCheck(projectId: string, trigger: "manual" | "schedule" = "manual"): Promise<Run> {
  const p = await requireProject(projectId);
  const running = (await store.listRuns({ projectId })).find((r) => r.status === "collecting");
  if (running) {
    if (trigger === "manual") throw new ValidationError("A check for this project is still collecting");
    return running; // a scheduled tick never stacks checks on top of each other
  }
  const seed = newSeed();
  // Scheduled checks run unattended, so platforms that need a person to paste answers are left out.
  const offered = p.platforms.filter((pl) => !PLATFORM_INFO[pl]?.retired);
  const platforms = trigger === "schedule" ? offered.filter((pl) => !MANUAL_PLATFORMS.includes(pl)) : offered;
  const keywords = p.keyword ? [p.keyword] : [...new Set(p.topics.flatMap((t) => t.keywords.map((k) => k.trim()).filter(Boolean)))];
  const setup: ResearchSetup = { name: p.name, keywords, attributes: p.attributes, market: p.market, platforms, brands: p.brands };
  const eco = p.keyword && p.palette;
  // Fresh wording each check: same 25 slots, different palette values, avoiding the last 4 checks' wordings.
  const previousTexts = eco
    ? [
        ...new Set(
          (await store.listRuns({ projectId }))
            .sort((a, b) => (b.checkNo ?? 0) - (a.checkNo ?? 0))
            .slice(0, 4)
            .flatMap((r) => (r.prompts ?? []).map((q) => q.text)),
        ),
      ]
    : [];
  const fresh = eco ? await (await import("@/server/llm/eco-writer")).writeEcosystem(ecoFor(p), p.palette!, seed, previousTexts) : null;
  const drafts = fresh ? fresh.rows.map((r) => ({ ...r, slotId: r.patternId })) : fillSlots(slotsFor(p.topics), { seed, market: p.market, attributes: p.attributes, previous: p.lastPatterns });
  const generated = !eco && p.wording === "ai" && drafts.length ? await aiWording(setup, drafts) : { prompts: drafts, note: fresh ? `Fresh wording: same 25 slots as the last check. ${fresh.note}` : undefined };
  // Own prompts are asked word for word, after the generated ones.
  const worded = { ...generated, prompts: numberPrompts([...generated.prompts, ...customToPrompts(p.customPrompts ?? [], p.topics, p.brands)]) };

  const now = new Date();
  const run = await store.insertRun({
    id: newRunId(),
    createdAt: now.toISOString(),
    setup,
    prompts: worded.prompts,
    status: "collecting",
    isDemo: false,
    templateVersion: eco ? "eco" : p.wording === "ai" ? "v3" : "v2",
    palette: eco ? p.palette : undefined,
    seed,
    promptNote: worded.note,
    geminiRepeats: config.geminiRepeats,
    projectId,
    checkNo: p.checks + 1,
    trigger,
  });
  await store.saveProject({
    ...p,
    checks: p.checks + 1,
    lastCheckAt: now.toISOString(),
    nextCheckAt: p.paused ? p.nextCheckAt : nextDue(p.schedule, now),
    lastPatterns: patternsOf(worded.prompts),
  });
  await enqueueRun(run.id);
  return run;
}

/** Projects whose next check is due. */
export async function dueProjects(now = new Date()) {
  return (await store.listProjects()).filter((p) => !p.paused && p.schedule !== "off" && p.nextCheckAt && new Date(p.nextCheckAt) <= now);
}

/** Checks combined into one rolling score. Four weekly checks is about a month. */
export const ROLLING_CHECKS = 4;

/**
 * One point per completed check for each brand, with the 95% range, so a reader can see
 * whether a change between checks is larger than the noise. `rolling` pools each check with
 * the ones before it (up to ROLLING_CHECKS): more answers, so a much narrower range.
 */
export async function trends(projectId: string) {
  const p = await requireProject(projectId);
  const checks = (await store.listRuns({ projectId })).filter((r) => r.status === "complete").sort((a, b) => (a.checkNo ?? 0) - (b.checkNo ?? 0));
  const names = (bs: Brand[]) => bs.map((b) => [b.name, ...b.aliases].join("|")).sort().join(",");
  const loaded: { run: Run; responses: Response[]; prompts: Prompt[] }[] = [];
  for (const run of checks) {
    let rs = await store.listResponses(run.id);
    // Brands changed since this check: read its answers again with today's brand list.
    if (names(run.setup.brands) !== names(p.brands)) rs = rs.map((r) => ({ ...r, brandInsights: undefined }));
    // Prompt ids repeat in every check (P001...): make them unique before pooling.
    const key = (id: string) => `${run.id}:${id}`;
    loaded.push({ run, responses: rs.map((r) => ({ ...r, id: key(r.id), promptId: key(r.promptId) })), prompts: run.prompts.map((q) => ({ ...q, id: key(q.id) })) });
  }
  const point = (set: typeof loaded) => {
    const last = set[set.length - 1].run;
    const responses = set.flatMap((x) => x.responses);
    const metrics = brandMetrics(responses, p.brands, set.flatMap((x) => x.prompts));
    return {
      runId: last.id,
      checkNo: last.checkNo,
      at: last.completedAt ?? last.createdAt,
      trigger: last.trigger,
      checks: set.length,
      answers: metrics[0]?.visibility.n ?? 0,
      brands: metrics.map((m) => ({
        name: m.name,
        isClient: m.isClient,
        visibility: m.visibility,
        avgPosition: m.avgPosition?.value ?? null,
        shareOfVoice: m.shareOfVoice,
        recommendationRate: m.mentions ? m.recommendationRate.value : null,
        netSentiment: m.netSentiment?.value ?? null,
      })),
    };
  };
  return {
    project: p,
    window: ROLLING_CHECKS,
    points: loaded.map((x) => point([x])),
    rolling: loaded.map((_, i) => point(loaded.slice(Math.max(0, i - ROLLING_CHECKS + 1), i + 1))),
  };
}

/** Latest check with answers, and the completed one before it (for the change). */
async function latestChecks(projectId: string) {
  const runs = (await store.listRuns({ projectId })).sort((a, b) => (b.checkNo ?? 0) - (a.checkNo ?? 0));
  const done = runs.filter((r) => r.status === "complete");
  const current = done[0] ?? runs[0];
  return { current, previous: current ? done.find((r) => (r.checkNo ?? 0) < (current.checkNo ?? 0)) : undefined, total: runs.length };
}

/** Dashboard of the latest check, with the previous check's score for the change. */
export async function projectDashboard(projectId: string) {
  const p = await requireProject(projectId);
  const { current, previous } = await latestChecks(projectId);
  if (!current) return { project: p, check: null, dashboard: null, previous: null };
  const now = dashboard(await store.listResponses(current.id), current.prompts, p.brands);
  const before = previous ? dashboard(await store.listResponses(previous.id), previous.prompts, p.brands) : null;
  return {
    project: p,
    check: { id: current.id, checkNo: current.checkNo, status: current.status, at: current.completedAt ?? current.createdAt },
    dashboard: now,
    previous: before && previous ? { checkNo: previous.checkNo, score: before.score, visibility: before.visibility, mentions: before.mentions, citations: before.citations } : null,
  };
}

/** One card per project for the list: latest score, change, mentions and citations. */
export async function projectSummaries() {
  const out = [];
  for (const p of await store.listProjects()) {
    const { current, previous } = await latestChecks(p.id);
    const d = current ? dashboard(await store.listResponses(current.id), current.prompts, p.brands) : null;
    const prev = previous ? dashboard(await store.listResponses(previous.id), previous.prompts, p.brands) : null;
    out.push({
      project: p,
      score: d && d.answers ? d.score : null,
      visibility: d?.visibility ?? null,
      change: d && prev && d.answers && prev.answers ? d.score - prev.score : null,
      changeReal: !!(d && prev && d.answers && prev.answers && clearlyDifferent(d.visibility, prev.visibility)),
      mentions: d?.mentions ?? 0,
      citations: d?.citations ?? 0,
      answers: d?.answers ?? 0,
      citedPages: d?.citedPages.length ?? 0,
      mentionsChange: d && prev ? d.mentions - prev.mentions : null,
      citationsChange: d && prev ? d.citations - prev.citations : null,
      citedPagesChange: d && prev ? d.citedPages.length - prev.citedPages.length : null,
      topCompetitor: d?.brands.find((b) => !b.isClient && b.mentions > 0) ? { name: d.brands.find((b) => !b.isClient && b.mentions > 0)!.name, score: Math.round(d.brands.find((b) => !b.isClient && b.mentions > 0)!.visibility.value * 100) } : null,
      lastCheckAt: current ? current.completedAt ?? current.createdAt : null,
      collecting: current?.status === "collecting",
      byPlatform: d?.byPlatform.map((x) => ({ platform: x.platform, score: Math.round(x.visibility.value * 100) })) ?? [],
    });
  }
  return out;
}
