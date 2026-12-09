/** Saving people's readings of answers, and scoring the tool against them. */
import { accuracy } from "@/domain/review/accuracy";
import type { BrandLabel, Review, Tone } from "@/domain/review/types";
import { SOURCE_TYPES, type Brand, type Response, type SourceType } from "@/domain/types";
import { requireRun, store } from "@/server/storage";
import { ValidationError } from "./run-service";

const TONES: Tone[] = ["positive", "neutral", "negative"];

export async function saveReview(runId: string, input: Partial<Review>) {
  const run = await requireRun(runId);
  if (run.isDemo) throw new ValidationError("The demo run holds made-up answers; review a real check instead.");
  const reviewer = String(input.reviewer ?? "").trim().slice(0, 40);
  if (!reviewer) throw new ValidationError("Enter your name before reviewing.");
  const response = (await store.listResponses(runId)).find((r) => r.id === input.responseId);
  if (!response) throw new ValidationError("That answer is not part of this run.");
  const brands: Record<string, BrandLabel> = {};
  for (const b of run.setup.brands) {
    const l = input.brands?.[b.name];
    if (typeof l?.named !== "boolean") throw new ValidationError(`Say whether ${b.name} is named.`);
    if (!l.named) brands[b.name] = { named: false };
    else {
      if (typeof l.recommended !== "boolean" || !TONES.includes(l.tone as Tone)) throw new ValidationError(`For ${b.name}, say whether it is recommended and the tone.`);
      brands[b.name] = { named: true, recommended: l.recommended, tone: l.tone };
    }
  }
  const sources: Record<string, SourceType> = {};
  for (const c of response.citations) {
    const t = input.sources?.[String(c.position)];
    if (t && (SOURCE_TYPES as readonly string[]).includes(t)) sources[String(c.position)] = t;
  }
  const review: Review = { responseId: response.id, reviewer, at: new Date().toISOString(), brands, sources };
  await store.putReview(runId, review);
  return review;
}

export async function runReviews(runId: string) {
  const run = await requireRun(runId);
  const [responses, reviews] = await Promise.all([store.listResponses(runId), store.listReviews(runId)]);
  return { reviews, accuracy: accuracy(responses, reviews, run.setup.brands) };
}

/** Accuracy over every reviewed answer of every real run. Each run is scored with its own brands. */
export async function overallAccuracy() {
  const runs = (await store.listRuns()).filter((r) => !r.isDemo);
  const responses: Response[] = [];
  const reviews: Review[] = [];
  const brands = new Map<string, Brand>();
  const perRun: { runId: string; name: string; checkNo?: number; reviewed: number }[] = [];
  for (const run of runs) {
    const rv = await store.listReviews(run.id);
    if (!rv.length) continue;
    // Ids repeat across runs (P001-Gemini-1): prefix them so answers stay distinct.
    const key = (id: string) => `${run.id}:${id}`;
    responses.push(...(await store.listResponses(run.id)).map((r) => ({ ...r, id: key(r.id) })));
    reviews.push(...rv.map((r) => ({ ...r, responseId: key(r.responseId) })));
    for (const b of run.setup.brands) brands.set(b.name, b);
    perRun.push({ runId: run.id, name: run.setup.name, checkNo: run.checkNo, reviewed: new Set(rv.map((r) => r.responseId)).size });
  }
  return { accuracy: accuracy(responses, reviews, [...brands.values()]), runs: perRun };
}
