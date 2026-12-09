/**
 * Headline brand metrics, each with a 95% range so a reader can tell signal from noise:
 *  - visibility: share of answers that name the brand
 *  - avgPosition: mean rank when named (1 = named first)
 *  - shareOfVoice: share of all tracked-brand mentions
 *  - recommendationRate: of answers naming the brand, share that put it forward as a pick
 *  - netSentiment: mean sentiment when named, -100..100
 *  - consistency: of prompt+platform pairs asked more than once where the brand appeared,
 *    share where it appeared every time (how dependable the presence is)
 */
import type { Brand, Prompt, Response } from "@/domain/types";
import { analyzeAnswer } from "@/domain/analysis/answer-analysis";
import { answered } from "./analytics";
import { meanCI, wilson, type Rate } from "./stats";

export interface BrandMetrics {
  name: string;
  isClient: boolean;
  mentions: number;
  visibility: Rate;
  avgPosition: { value: number; low: number; high: number; n: number } | null;
  shareOfVoice: number;
  recommendationRate: Rate;
  netSentiment: { value: number; low: number; high: number; n: number } | null;
  consistency: Rate | null;
}

/** Older stored answers have no per-brand analysis: compute it on the fly. */
export const insightsOf = (r: Response, brands: Brand[]) => r.brandInsights ?? analyzeAnswer(r.answer, brands);

/**
 * Pass `prompts` so answers to branded prompts (ones that name a tracked brand) are left
 * out: asking "is Stridely good?" makes every answer mention Stridely.
 */
export function brandMetrics(rs: Response[], brands: Brand[], prompts?: Prompt[]): BrandMetrics[] {
  const branded = new Set((prompts ?? []).filter((p) => p.branded).map((p) => p.id));
  const ans = answered(rs).filter((r) => !branded.has(r.promptId));
  const per = ans.map((r) => ({ r, ins: insightsOf(r, brands) }));
  const totalMentions = per.reduce((s, x) => s + x.ins.length, 0);

  // Group repeats of the same question on the same platform.
  const groups = new Map<string, typeof per>();
  for (const x of per) {
    const k = `${x.r.promptId}|${x.r.platform}`;
    groups.set(k, [...(groups.get(k) ?? []), x]);
  }
  const repeated = [...groups.values()].filter((g) => g.length > 1);

  return brands.map((b) => {
    const hits = per.map((x) => x.ins.find((i) => i.brand === b.name)).filter((i): i is NonNullable<typeof i> => !!i);
    const appeared = repeated.filter((g) => g.some((x) => x.ins.some((i) => i.brand === b.name)));
    const always = appeared.filter((g) => g.every((x) => x.ins.some((i) => i.brand === b.name)));
    return {
      name: b.name,
      isClient: b.role === "client",
      mentions: hits.length,
      visibility: wilson(hits.length, ans.length),
      avgPosition: hits.length ? meanCI(hits.map((h) => h.rank)) : null,
      shareOfVoice: totalMentions ? hits.length / totalMentions : 0,
      recommendationRate: wilson(hits.filter((h) => h.recommended).length, hits.length),
      netSentiment: hits.length ? scale(meanCI(hits.map((h) => h.sentiment)), 100) : null,
      consistency: appeared.length ? wilson(always.length, appeared.length) : null,
    };
  });
}

function scale<T extends { value: number; low: number; high: number }>(x: T, k: number): T {
  return { ...x, value: Math.round(x.value * k), low: Math.round(Math.max(-1, x.low) * k), high: Math.round(Math.min(1, x.high) * k) };
}
