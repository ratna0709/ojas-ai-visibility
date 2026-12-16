/**
 * Use cases for research runs. API routes call these; these call the domain (pure logic),
 * storage, queue and LLM modules. Nothing below this layer knows about HTTP.
 */
import { summarize } from "@/domain/analytics/findings";
import { generatePrompts, newSeed } from "@/domain/prompts/engine";
import { checkRows, cleanPalette, ecoInput, type Palette } from "@/domain/prompts/ecosystem";
export { ecoInput };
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
  const retired = setup.platforms.filter((p) => PLATFORM_INFO[p].retired);
  if (retired.length) throw new ValidationError(`No longer offered: ${retired.join(", ")}`);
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

/** One keyword -> 25 prompts. AI (free) only drafts the palette; rules build and check the prompts. */
async function buildEcosystem(setup: ResearchSetup, seed: number, palette?: Palette, previous: string[] = []) {
  const input = ecoInput(setup);
  const drafted = palette ? { palette, note: "Prompts rebuilt from your palette." } : await (await import("@/server/llm/palette")).draftPalette(input);
  const written = await (await import("@/server/llm/eco-writer")).writeEcosystem(input, drafted.palette, seed, previous);
  return { prompts: written.rows, palette: drafted.palette, note: written.note, version: "eco" as const };
}

/** Collect prompt texts from the last 4 one-off/project runs for the same single keyword so patterns don't repeat. */
async function recentEcoTexts(keyword: string): Promise<string[]> {
  const kw = keyword.trim().toLowerCase();
  const runs = await store.listRuns();
  return [
    ...new Set(
      runs
        .filter((r) => r.templateVersion === "eco" && r.setup.keywords[0]?.trim().toLowerCase() === kw)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 4)
        .flatMap((r) => (r.prompts ?? []).map((p) => p.text)),
    ),
  ];
}

export async function createRun(setup: ResearchSetup, version?: TemplateVersion) {
  const n = setup?.keywords?.filter((k) => k?.trim()).length ?? 0;
  const eco = version === "eco" || (version === undefined && n === 1);
  if (eco ? n !== 1 : n !== 5) throw new ValidationError(eco ? "Enter one keyword" : "Exactly 5 keywords are required");
  validateSetup(setup);
  const seed = newSeed();
  const singleKw = setup.keywords.find((k) => k?.trim())!;
  const previous = eco ? await recentEcoTexts(singleKw) : [];
  const built = eco ? await buildEcosystem({ ...setup, keywords: [singleKw] }, seed, undefined, previous) : { palette: undefined, ...(await buildPrompts(setup, version ?? "v2", seed)) };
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
    palette: built.palette,
  });
}

export async function updateRun(id: string, body: { prompts?: Prompt[]; status?: RunStatus; regenerate?: { version?: TemplateVersion; palette?: Palette } }) {
  // Generate outside the update: an LLM call can take a while and must not block this run's other writes.
  const current = await requireRun(id);
  const ecoRun = current.templateVersion === "eco";
  const regen =
    body.regenerate && current.status === "draft" && !current.projectId
      ? await (async () => {
          const seed = newSeed();
          if (ecoRun) {
            const pal = body.regenerate!.palette ? cleanPalette(body.regenerate!.palette, ecoInput(current.setup), "edited") : current.palette;
            const prev = [...new Set([...(current.prompts ?? []).map((p) => p.text), ...(await recentEcoTexts(current.setup.keywords[0] ?? ""))])];
            return { seed, ...(await buildEcosystem(current.setup, seed, pal, prev)) };
          }
          return { seed, palette: undefined, ...(await buildPrompts(current.setup, body.regenerate!.version ?? current.templateVersion ?? "v2", seed)) };
        })()
      : null;
  return store.updateRun(id, (r) => {
    const draft = r.status === "draft";
    if (regen && draft) Object.assign(r, { prompts: regen.prompts, templateVersion: regen.version, seed: regen.seed, promptNote: regen.note, ...(regen.palette ? { palette: regen.palette } : {}) });
    // Edited ecosystem prompts are re-checked so the QA columns stay true.
    if (body.prompts && draft) r.prompts = ecoRun ? checkRows(body.prompts, ecoInput(r.setup), r.palette) : body.prompts;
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
  if (!run.isDemo) {
    const { triggerCitationIntelligence } = await import("@/server/services/ci-runner");
    await triggerCitationIntelligence(id).catch((e) => console.error("[ci-trigger]", e));
  }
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
