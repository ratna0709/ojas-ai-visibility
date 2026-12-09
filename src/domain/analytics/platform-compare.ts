/**
 * Two platforms asked the same prompts, side by side: do they name the same brands, pick
 * the same leader, and treat the client the same way? Used to judge whether a free source
 * gives the same picture as a paid one before choosing between them.
 */
import type { Brand, Platform, Prompt, Response } from "@/domain/types";
import { answered } from "./analytics";
import { insightsOf } from "./brand-metrics";
import { clearlyDifferent, wilson, type Rate } from "./stats";

/** Bars for calling two sources interchangeable. Our own judgement, not an industry standard. */
export const AGREE = { client: 0.85, overlap: 0.6, minPrompts: 20 };

interface Side {
  brands: Set<string>;
  recommended: Set<string>;
  top: string | null;
  citations: number;
}

export interface PromptPair {
  promptId: string;
  text: string;
  a: string[];
  b: string[];
  /** Brands both name, over brands either names (1 when both name none). */
  overlap: number;
  sameTop: boolean;
  sameClient: boolean;
}

export interface PlatformComparison {
  a: Platform;
  b: Platform;
  /** Prompts both platforms answered. */
  prompts: number;
  brands: { name: string; isClient: boolean; a: Rate; b: Rate; differs: boolean }[];
  overlap: number;
  sameTop: Rate;
  sameClient: Rate;
  sameRecommended: number;
  citations: { a: number; b: number };
  pairs: PromptPair[];
  verdict: "Same picture" | "Different picture" | "Too few prompts to say";
  reasons: string[];
}

const jaccard = (x: Set<string>, y: Set<string>) => {
  const all = new Set([...x, ...y]);
  return all.size ? [...x].filter((v) => y.has(v)).length / all.size : 1;
};

export function comparePlatforms(rs: Response[], prompts: Prompt[], brands: Brand[], a: Platform, b: Platform): PlatformComparison {
  const client = brands.find((x) => x.role === "client")?.name;
  // Repeats of one prompt on one platform are read together.
  const sides = (p: Platform) => {
    const m = new Map<string, Side>();
    for (const r of answered(rs).filter((x) => x.platform === p)) {
      const s = m.get(r.promptId) ?? { brands: new Set<string>(), recommended: new Set<string>(), top: null, citations: 0 };
      for (const i of insightsOf(r, brands)) {
        s.brands.add(i.brand);
        if (i.recommended) s.recommended.add(i.brand);
        if (i.rank === 1 && !s.top) s.top = i.brand;
      }
      s.citations += r.citations.length;
      m.set(r.promptId, s);
    }
    return m;
  };
  const A = sides(a);
  const B = sides(b);
  const both = prompts.filter((p) => A.has(p.id) && B.has(p.id));
  const pairs = both.map((p) => {
    const x = A.get(p.id)!;
    const y = B.get(p.id)!;
    return { promptId: p.id, text: p.text, a: [...x.brands], b: [...y.brands], overlap: jaccard(x.brands, y.brands), sameTop: x.top === y.top, sameClient: !client || x.brands.has(client) === y.brands.has(client) };
  });
  const n = pairs.length;
  const mean = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0);
  const rows = brands.map((br) => {
    const ra = wilson(both.filter((p) => A.get(p.id)!.brands.has(br.name)).length, n);
    const rb = wilson(both.filter((p) => B.get(p.id)!.brands.has(br.name)).length, n);
    return { name: br.name, isClient: br.role === "client", a: ra, b: rb, differs: n > 0 && clearlyDifferent(ra, rb) };
  });
  const overlap = mean(pairs.map((p) => p.overlap));
  const sameClient = wilson(pairs.filter((p) => p.sameClient).length, n);
  const differing = rows.filter((r) => r.differs).map((r) => r.name);
  const reasons: string[] = [];
  if (n < AGREE.minPrompts) reasons.push(`Only ${n} prompt${n === 1 ? "" : "s"} answered by both; ${AGREE.minPrompts} or more are needed for a fair call.`);
  if (sameClient.value < AGREE.client) reasons.push(`They agree on whether the client is named in ${Math.round(sameClient.value * 100)}% of prompts (bar: ${AGREE.client * 100}%).`);
  if (overlap < AGREE.overlap) reasons.push(`On average they share ${Math.round(overlap * 100)}% of the brands they name (bar: ${AGREE.overlap * 100}%).`);
  if (differing.length) reasons.push(`Visibility is clearly different for ${differing.join(", ")}.`);
  return {
    a,
    b,
    prompts: n,
    brands: rows,
    overlap,
    sameTop: wilson(pairs.filter((p) => p.sameTop).length, n),
    sameClient,
    sameRecommended: mean(both.map((p) => jaccard(A.get(p.id)!.recommended, B.get(p.id)!.recommended))),
    citations: { a: both.reduce((s, p) => s + A.get(p.id)!.citations, 0), b: both.reduce((s, p) => s + B.get(p.id)!.citations, 0) },
    pairs: pairs.sort((x, y) => x.overlap - y.overlap),
    verdict: n < AGREE.minPrompts ? "Too few prompts to say" : reasons.length ? "Different picture" : "Same picture",
    reasons,
  };
}
