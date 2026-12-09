/**
 * How often the tool's reading of an answer matches people's. The reference is what the
 * reviewers say: with two or more reviewers, only the calls they agree on count (the rest
 * is reported as disagreement, since nobody can be scored against an unsettled call).
 */
import { insightsOf } from "@/domain/analytics/brand-metrics";
import { wilson, type Rate } from "@/domain/analytics/stats";
import type { Brand, Response, SourceType } from "@/domain/types";
import type { Review, Tone } from "./types";

export const TARGETS = { detection: 0.95, recommended: 0.85, tone: 0.8, sourceType: 0.9 } as const;
export type Measure = keyof typeof TARGETS;

export interface Miss {
  responseId: string;
  measure: Measure;
  /** Brand name, or the cited website. */
  subject: string;
  tool: string;
  people: string;
  evidence: string;
}

export interface Accuracy {
  answersReviewed: number;
  reviewers: string[];
  /** Share of calls on which two reviewers of the same answer agreed; null with one reviewer. */
  agreement: Rate | null;
  scores: Record<Measure, Rate>;
  /** Of the brands people found, the share the tool found too; and the reverse. */
  found: Rate;
  correct: Rate;
  misses: Miss[];
}

/** The tool's sentiment number as the three tones people label. */
export const toneOf = (sentiment: number): Tone => (sentiment > 0.15 ? "positive" : sentiment < -0.15 ? "negative" : "neutral");

/** One value when every reviewer who answered gave the same; undefined when they differ or none answered. */
function settled<T>(values: (T | undefined)[]): { value?: T; asked: boolean; agreed: boolean } {
  const given = values.filter((v): v is T => v !== undefined);
  const agreed = given.length > 0 && given.every((v) => v === given[0]);
  return { value: agreed ? given[0] : undefined, asked: given.length > 1, agreed };
}

export function accuracy(responses: Response[], reviews: Review[], brands: Brand[]): Accuracy {
  const byResponse = new Map<string, Review[]>();
  for (const rv of reviews) byResponse.set(rv.responseId, [...(byResponse.get(rv.responseId) ?? []), rv]);
  const tally: Record<Measure, [number, number]> = { detection: [0, 0], recommended: [0, 0], tone: [0, 0], sourceType: [0, 0] };
  const misses: Miss[] = [];
  let agreeOk = 0;
  let agreeN = 0;
  let foundOk = 0;
  let foundN = 0;
  let correctOk = 0;
  let correctN = 0;
  let answersReviewed = 0;
  const score = (m: Measure, ok: boolean, miss: Omit<Miss, "measure">) => {
    tally[m][1]++;
    if (ok) tally[m][0]++;
    else misses.push({ measure: m, ...miss });
  };
  const agree = (s: { asked: boolean; agreed: boolean }) => {
    if (!s.asked) return;
    agreeN++;
    if (s.agreed) agreeOk++;
  };

  for (const r of responses) {
    const rvs = byResponse.get(r.id);
    if (!rvs?.length) continue;
    answersReviewed++;
    const tool = insightsOf(r, brands);
    for (const b of brands) {
      const labels = rvs.map((rv) => rv.brands[b.name]).filter(Boolean);
      if (!labels.length) continue;
      const t = tool.find((i) => i.brand === b.name);
      const named = settled(labels.map((l) => l.named));
      agree(named);
      if (named.value === undefined) continue;
      score("detection", !!t === named.value, { responseId: r.id, subject: b.name, tool: t ? "named" : "not named", people: named.value ? "named" : "not named", evidence: t?.evidence ?? "" });
      if (named.value) {
        foundN++;
        if (t) foundOk++;
      }
      if (t) {
        correctN++;
        if (named.value) correctOk++;
      }
      if (!t || !named.value) continue;
      const rec = settled(labels.filter((l) => l.named).map((l) => l.recommended));
      agree(rec);
      if (rec.value !== undefined) score("recommended", t.recommended === rec.value, { responseId: r.id, subject: b.name, tool: t.recommended ? "recommended" : "mentioned only", people: rec.value ? "recommended" : "mentioned only", evidence: t.evidence });
      const tone = settled(labels.filter((l) => l.named).map((l) => l.tone));
      agree(tone);
      if (tone.value !== undefined) score("tone", toneOf(t.sentiment) === tone.value, { responseId: r.id, subject: b.name, tool: toneOf(t.sentiment), people: tone.value, evidence: t.evidence });
    }
    for (const c of r.citations) {
      const type = settled<SourceType>(rvs.map((rv) => rv.sources?.[String(c.position)]));
      agree(type);
      if (type.value !== undefined) score("sourceType", c.sourceType === type.value, { responseId: r.id, subject: c.domain, tool: c.sourceType, people: type.value, evidence: c.title });
    }
  }
  return {
    answersReviewed,
    reviewers: [...new Set(reviews.map((r) => r.reviewer))].sort(),
    agreement: agreeN ? wilson(agreeOk, agreeN) : null,
    scores: { detection: wilson(...tally.detection), recommended: wilson(...tally.recommended), tone: wilson(...tally.tone), sourceType: wilson(...tally.sourceType) },
    found: wilson(foundOk, foundN),
    correct: wilson(correctOk, correctN),
    misses,
  };
}
