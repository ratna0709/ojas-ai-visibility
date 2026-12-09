/**
 * Executive-summary facts, computed once and used by both the rule-based findings and the
 * Claude-written ones. `facts` is the only data the LLM sees, and every number in its text
 * must match one of these values (see verifyNumbers).
 */
import { SOURCE_TYPES, type Response, type Run } from "@/domain/types";
import { brandMetrics } from "./brand-metrics";
import { clearlyDifferent } from "./stats";
import { answered, brandRates, heatmap, opportunities, sourceStats } from "./analytics";

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

export function summarize(run: Run, rs: Response[]) {
  const client = run.setup.brands.find((b) => b.role === "client")!;
  const ans = answered(rs);
  const stats = sourceStats(rs);
  const topType = [...stats.stats].sort((a, b) => b.share - a.share)[0];
  const leaders = heatmap(rs, run.prompts).map((row) => {
    const best = SOURCE_TYPES.reduce((a, t) => (row.cells[t] > row.cells[a] ? t : a), SOURCE_TYPES[0]);
    return { intent: row.intent, type: best, share: row.cells[best], n: row.totalCitations };
  });
  const rates = brandRates(rs, run.setup.brands.map((b) => b.name), client.domain, Object.fromEntries(run.setup.brands.map((b) => [b.name, b.domain])));
  const me = rates.find((r) => r.isClient)!;
  const comps = rates.filter((r) => !r.isClient).sort((a, b) => b.mentionRate - a.mentionRate);
  const opps = opportunities(rs, run.prompts, run.setup.platforms);
  const bm = brandMetrics(rs, run.setup.brands, run.prompts);
  const myM = bm.find((b) => b.isClient)!;
  const rivalM = bm.filter((b) => !b.isClient).sort((a, b) => b.visibility.value - a.visibility.value)[0];
  const range = (r: { low: number; high: number }) => `${pct(r.low)}–${pct(r.high)}`;

  const ruleFindings = [
    `Across ${ans.length} AI answers on ${run.setup.platforms.length} platforms, ${topType?.type} sources received the largest share of citations (${pct(topType?.share ?? 0)} of ${stats.totalCitations}).`,
    ...leaders.map((l) => `${l.intent} prompts: ${l.type} leads with ${pct(l.share)} of citations (n = ${l.n}).`),
    `${client.name} is named in ${pct(me.mentionRate)} of answers and cited as a source in ${pct(me.citationRate)}; the most-mentioned competitor, ${comps[0]?.name}, is named in ${pct(comps[0]?.mentionRate ?? 0)}.`,
    myM.mentions
      ? `When ${client.name} is named, it is put forward as a pick in ${pct(myM.recommendationRate.value)} of answers, at an average position of ${myM.avgPosition!.value.toFixed(1)}, with net sentiment ${myM.netSentiment!.value}.`
      : `${client.name} is not named in any answer yet, so position, recommendation and sentiment cannot be measured.`,
    ...(rivalM
      ? [
          clearlyDifferent(myM.visibility, rivalM.visibility)
            ? `The visibility gap to ${rivalM.name} is real: ${pct(myM.visibility.value)} (range ${range(myM.visibility)}) vs ${pct(rivalM.visibility.value)} (range ${range(rivalM.visibility)}).`
            : `${client.name} (${pct(myM.visibility.value)}) and ${rivalM.name} (${pct(rivalM.visibility.value)}) are within each other's ranges; collect more answers before treating the difference as real.`,
        ]
      : []),
  ];

  const facts = {
    answers: ans.length,
    citations: stats.totalCitations,
    platforms: run.setup.platforms,
    client: { name: client.name, mentionRate: pct(me.mentionRate), citationRate: pct(me.citationRate) },
    competitors: comps.map((c) => ({ name: c.name, mentionRate: pct(c.mentionRate), citationRate: pct(c.citationRate) })),
    brandScorecard: bm.map((b) => ({
      name: b.name,
      isClient: b.isClient,
      visibility: pct(b.visibility.value),
      visibilityRange: range(b.visibility),
      avgPosition: b.avgPosition ? b.avgPosition.value.toFixed(1) : null,
      shareOfVoice: pct(b.shareOfVoice),
      recommendedWhenNamed: b.mentions ? pct(b.recommendationRate.value) : null,
      netSentiment: b.netSentiment ? b.netSentiment.value : null,
      consistency: b.consistency ? pct(b.consistency.value) : null,
    })),
    visibilityGapIsReal: rivalM ? clearlyDifferent(myM.visibility, rivalM.visibility) : null,
    sourceShare: stats.stats.filter((s) => s.share > 0).map((s) => ({ type: s.type, share: pct(s.share) })),
    leadingSourceByIntent: leaders.map((l) => ({ intent: l.intent, type: l.type, share: pct(l.share), citations: l.n })),
    topOpportunities: opps.slice(0, 5).map((o) => ({ intent: o.intent, type: o.type, share: pct(o.share), gap: o.gap.toFixed(2), confidence: o.confidence, action: o.action })),
  };
  return { client, ruleFindings, facts, top3: opps.slice(0, 3), answers: ans.length, citations: stats.totalCitations };
}

/** Every number written in `text` must appear somewhere in `facts`. Returns the ones that do not. */
export function unverifiedNumbers(text: string, facts: unknown): string[] {
  const allowed = new Set((JSON.stringify(facts).match(/\d+(?:\.\d+)?%?/g) ?? []).map((n) => n));
  const seen = text.match(/\d+(?:\.\d+)?%?/g) ?? [];
  return seen.filter((n) => !allowed.has(n) && !/^[1-5]$/.test(n)); // small counts like "top 3" are fine
}
