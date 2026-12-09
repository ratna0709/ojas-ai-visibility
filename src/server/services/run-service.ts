/**
 * Use cases for research runs. API routes call these; these call the domain (pure logic),
 * storage, queue and LLM modules. Nothing below this layer knows about HTTP.
 */
import { summarize } from "@/domain/analytics/findings";
import { generatePrompts, LATEST_TEMPLATE, newSeed } from "@/domain/prompts/engine";
import { MANUAL_PLATFORMS, PLATFORMS, type Prompt, type ResearchSetup, type Run, type RunStatus, type TemplateVersion } from "@/domain/types";
import { config } from "@/server/config";
import { liveAvailable } from "@/server/collectors";
import { PLATFORM_INFO } from "@/domain/platforms";
import { cancelRun, enqueueRun, onRunDrained, retryFailed } from "@/server/queue/job-queue";
import { requireRun, store, type Insights } from "@/server/storage";

export class ValidationError extends Error {}

// Claude modules load only when AI is on, so the app runs without the Anthropic SDK installed.
const llmEnabled = () => config.llm.enabled;

export const newRunId = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function validateSetup(setup: Partial<ResearchSetup>) {
  const bad = (setup.platforms ?? []).filter((p) => !(PLATFORMS as readonly string[]).includes(p));
  if (!setup.platforms?.length || bad.length) throw new ValidationError(`Unknown or missing platforms: ${bad.join(", ") || "none given"}`);
  // Live mode: a live platform needs its key, or its answers would never arrive.
  if (config.mode === "live") {
    const off = setup.platforms.filter((p) => PLATFORM_INFO[p].how === "live" && !liveAvailable(p));
    if (off.length) throw new ValidationError(`Not connected: ${off.map((p) => `${p} (add ${PLATFORM_INFO[p].keyEnv})`).join(", ")}. Add the key to .env.local and restart, or untick it.`);
  }
  if (!setup.brands?.some((b) => b.role === "client")) throw new ValidationError("A client brand is required");
  if (setup.brands.some((b) => !b.name?.trim())) throw new ValidationError("Every brand needs a name");
}

/** Claude rewrites the drafts when AI is on; each prompt that fails the checks keeps its draft. */
export async function aiWording(setup: ResearchSetup, drafts: Prompt[]) {
  if (!llmEnabled()) return { prompts: drafts, note: "AI writing is off; used the varied bank." };
  const { writePrompts } = await import("@/server/llm/prompt-writer");
  const out = await writePrompts(setup, drafts);
  return {
    prompts: out.prompts,
    note: out.error ? `AI writing failed (${out.error}); used the varied bank.` : `${out.accepted}/${drafts.length} written by AI, the rest from the bank after checks.`,
  };
}

/** Build the 25 prompts of a one-off run. v3 asks Claude to rewrite the v2 slots; without an LLM it stays v2. */
async function buildPrompts(setup: ResearchSetup, version: TemplateVersion, seed: number) {
  const effective: TemplateVersion = version === "v3" && !llmEnabled() ? "v2" : version;
  const drafts = generatePrompts(setup.keywords, setup.attributes, { version: effective, seed, market: setup.market });
  if (effective !== "v3") return { prompts: drafts, version: effective, note: version !== effective ? "AI writing is off; used the v2 bank." : undefined };
  return { version: effective, ...(await aiWording(setup, drafts)) };
}

export async function createRun(setup: ResearchSetup, version: TemplateVersion = LATEST_TEMPLATE) {
  if (!setup?.keywords || setup.keywords.length !== 5 || setup.keywords.some((k) => !k.trim())) throw new ValidationError("Exactly 5 keywords are required");
  validateSetup(setup);
  const seed = newSeed();
  const built = await buildPrompts(setup, version, seed);
  return store.insertRun({
    id: newRunId(),
    createdAt: new Date().toISOString(),
    setup,
    prompts: built.prompts,
    status: "draft",
    isDemo: false,
    templateVersion: built.version,
    seed,
    promptNote: built.note,
    geminiRepeats: config.geminiRepeats,
  });
}

export async function updateRun(id: string, body: { prompts?: Prompt[]; status?: RunStatus; regenerate?: { version?: TemplateVersion } }) {
  // Generate outside the update: an LLM call can take a while and must not block this run's other writes.
  const current = await requireRun(id);
  const regen =
    body.regenerate && current.status === "draft" && !current.projectId
      ? await (async () => {
          const seed = newSeed();
          return { seed, ...(await buildPrompts(current.setup, body.regenerate!.version ?? current.templateVersion ?? LATEST_TEMPLATE, seed)) };
        })()
      : null;
  return store.updateRun(id, (r) => {
    const draft = r.status === "draft";
    if (regen && draft) Object.assign(r, { prompts: regen.prompts, templateVersion: regen.version, seed: regen.seed, promptNote: regen.note });
    if (body.prompts && draft) r.prompts = body.prompts;
    if (body.status) {
      r.status = body.status;
      if (body.status === "complete") r.completedAt ??= new Date().toISOString();
    }
  });
}

export async function startCollection(id: string) {
  await store.updateRun(id, (r) => {
    if (r.status === "prompts-approved") r.status = "collecting";
  });
  const queued = await enqueueRun(id);
  if (!queued) await finishIfDone(id); // nothing to collect (e.g. manual-only platforms already captured)
  return queued;
}

export const retry = retryFailed;

export async function removeRun(id: string) {
  cancelRun(id);
  await store.deleteRun(id);
}

/**
 * Close a run whose automatic answers are all in (answered or failed for good).
 * Project checks close here so trends update without anyone clicking; pasted answers for
 * manual platforms can still be added afterwards and update the results. One-off runs with
 * manual platforms stay open until the person marks them complete.
 */
export async function finishIfDone(id: string) {
  const run = await store.getRun(id);
  if (!run || run.status !== "collecting") return;
  const hasManual = run.setup.platforms.some((p) => MANUAL_PLATFORMS.includes(p));
  if (hasManual && !run.projectId) return;
  await store.updateRun(id, (r) => {
    if (r.status === "collecting") {
      r.status = "complete";
      r.completedAt = new Date().toISOString();
    }
  });
}
onRunDrained("finish-run", finishIfDone);

/** Summary findings: Claude-written when available and verified, otherwise rule-based. Cached until answers change. */
export async function getFindings(id: string): Promise<Insights> {
  const run = await requireRun(id);
  const cached = await store.getInsights(id);
  if (cached) return cached;
  const s = summarize(run, await store.listResponses(id));
  const ai = llmEnabled() ? await (await import("@/server/llm/insights")).writeFindings(s.facts) : null;
  const insights: Insights = ai && ai.source === "llm" ? { findings: ai.findings, source: "llm" } : { findings: s.ruleFindings, source: "rules", note: ai?.error };
  await store.setInsights(id, insights);
  return insights;
}

export type { Run };
