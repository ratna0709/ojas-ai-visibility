/** Every answer (API job or manual capture) is stored through here, so enrichment is applied once, in one place. */
import { analyzeAnswer } from "@/domain/analysis/answer-analysis";
import type { Brand, Response } from "@/domain/types";
import { config } from "@/server/config";
import { checkCitations, pageCheckOn } from "@/server/pages/check-citations";
import { requireRun, store } from "@/server/storage";

/** Rule-based analysis always; with AI on, unknown websites are classified and brand judgements refined by Claude. */
async function enrich(response: Response, brands: Brand[], real: boolean): Promise<Response> {
  let r: Response = { ...response, brandInsights: response.brandInsights ?? analyzeAnswer(response.answer, brands) };
  // Real answers only: open each cited page (free web requests) to see which brands it names.
  if (real && config.mode === "live" && pageCheckOn()) r = await checkCitations(r, brands);
  if (!config.llm.enabled) return r;
  const { enrichResponse } = await import("@/server/llm/domain-classifier");
  const { refineInsights } = await import("@/server/llm/answer-analyst");
  const [withSources, refined] = await Promise.all([enrichResponse(r), refineInsights(r.answer, brands, r.brandInsights!)]);
  return { ...withSources, brandInsights: refined.insights };
}

/** Re-open the cited pages of every stored answer of a run (for answers collected before page checks existed). */
export async function recheckPages(runId: string) {
  const run = await requireRun(runId);
  if (run.isDemo) return { answers: 0, pages: 0, read: 0 };
  const rs = (await store.listResponses(runId)).filter((r) => r.citations.length);
  const done = await Promise.all(rs.map((r) => checkCitations(r, run.setup.brands)));
  await store.putResponses(runId, done);
  const cs = done.flatMap((r) => r.citations);
  return { answers: done.length, pages: cs.length, read: cs.filter((c) => c.checked).length };
}

export async function storeResponse(runId: string, response: Response) {
  const run = await requireRun(runId);
  const enriched = await enrich(response, run.setup.brands, !run.isDemo);
  await store.putResponses(runId, [enriched]); // also clears this job's failure and the cached findings
  return enriched;
}
