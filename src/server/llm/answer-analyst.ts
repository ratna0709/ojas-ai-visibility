/**
 * Optional Claude pass over one answer: refines `recommended` and `sentiment` for brands the
 * rule-based analysis already found. Guardrails:
 *  - Claude only judges brands that code found in the text (it cannot add mentions);
 *  - rank always stays the rule-based one (text order is a fact, not a judgement);
 *  - each judgement must quote the answer verbatim and the quote must name that brand,
 *    otherwise the rule-based result for that brand is kept.
 */
import type { Brand, BrandInsight } from "@/domain/types";
import { LlmError, structured } from "./client";
import { lazySchema } from "./runtime";

const Output = lazySchema((z) =>
  z.object({
    brands: z.array(
      z.object({
        brand: z.string(),
        recommended: z.boolean(),
        sentiment: z.number(),
        quote: z.string(),
      }),
    ),
  }),
);

const SYSTEM = `You analyse how an AI assistant's answer treats specific brands.
For each brand listed, decide:
- recommended: true only if the answer puts the brand forward as a choice the reader should consider (a pick, a top option, a suggestion). Being merely named, listed as an example of a category, or warned against is false.
- sentiment: from -1 (clearly negative) through 0 (neutral or factual) to 1 (clearly positive), based only on what the answer says about that brand.
- quote: the shortest exact passage from the answer that supports your judgement. Copy it character for character, and make sure it contains the brand's name.
Judge only the brands listed. Do not infer from outside knowledge.`;

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export async function refineInsights(answer: string, brands: Brand[], rules: BrandInsight[]): Promise<{ insights: BrandInsight[]; refined: number; error?: string }> {
  if (!rules.length) return { insights: rules, refined: 0 };
  const byName = new Map(brands.map((b) => [b.name, b]));
  try {
    const { data } = await structured({
      schema: Output(),
      system: SYSTEM,
      user: JSON.stringify({ brands: rules.map((r) => r.brand), answer }),
      effort: "low",
      maxTokens: 4000,
    });
    const text = norm(answer);
    let refined = 0;
    const insights = rules.map((r) => {
      const j = (data.brands as { brand: string; recommended: boolean; sentiment: number; quote: string }[]).find((x) => x.brand === r.brand);
      const b = byName.get(r.brand);
      if (!j || !b) return r;
      const quote = norm(j.quote);
      const namesBrand = [b.name, ...b.aliases].some((n) => n && quote.includes(n.toLowerCase()));
      if (!quote || !text.includes(quote) || !namesBrand) return r;
      refined++;
      return { ...r, recommended: j.recommended, sentiment: +Math.max(-1, Math.min(1, j.sentiment)).toFixed(2), evidence: j.quote.trim().slice(0, 240), method: "llm" as const };
    });
    return { insights, refined };
  } catch (e) {
    if (!(e instanceof LlmError)) throw e;
    return { insights: rules, refined: 0, error: e.message };
  }
}
