import { INTENTS, PLATFORMS, SOURCE_TYPES, type Intent, type Platform, type Prompt, type Response, type SourceType } from "@/domain/types";

export const INTENT_VALUE: Record<Intent, number> = {
  Informational: 1,
  Instructional: 1,
  Comparative: 2,
  Commercial: 3,
  Transactional: 3,
};

export const EASE: Record<SourceType, number> = {
  "Client site": 1,
  "Competitor site": 1,
  Marketplace: 1,
  "UGC / Forum": 0.7,
  Video: 0.7,
  Social: 0.7,
  Reference: 0.7,
  "Editorial / Publisher": 0.5,
  "News / PR": 0.5,
  Institutional: 0.5,
  Other: 0.5,
};

export const PITCH_MAP: Record<SourceType, string> = {
  "Editorial / Publisher": "Digital PR and listicle outreach, affiliate partnerships",
  "UGC / Forum": "Genuine community participation, helpful answers, disclosed AMAs",
  Video: "How-to and styling videos, creator collaborations",
  Marketplace: "Listing optimisation: titles, reviews, A+ content",
  "Competitor site": "Own-site gaps: guides, comparison pages, FAQs",
  "Client site": "Protect and expand: schema, FAQs, fresher content",
  Reference: "Entity building: consistent brand facts in trusted directories",
  "News / PR": "Press campaigns, launches, founder stories",
  Social: "Social content and influencer seeding",
  Institutional: "Partnerships and certifications with industry bodies",
  Other: "Review manually",
};

export interface Slice {
  intent?: Intent;
  platform?: Platform;
}

export function inSlice(r: Response, prompts: Map<string, Prompt>, s: Slice) {
  const p = prompts.get(r.promptId);
  if (!p) return false;
  if (s.intent && p.intent !== s.intent) return false;
  if (s.platform && r.platform !== s.platform) return false;
  return true;
}

/** Answers that exist (a missing AI Overview is data, not an answer). */
export const answered = (rs: Response[]) => rs.filter((r) => r.aioPresent);

export interface TypeStat {
  type: SourceType;
  citations: number;
  share: number; // Citation Share, sums to 1
  answersWith: number;
  presence: number; // Presence Rate
}

export function sourceStats(rs: Response[]): { stats: TypeStat[]; totalCitations: number; answers: number } {
  const ans = answered(rs);
  const total = ans.reduce((s, r) => s + r.citations.length, 0);
  const stats = SOURCE_TYPES.map((type) => {
    const citations = ans.reduce((s, r) => s + r.citations.filter((c) => c.sourceType === type).length, 0);
    const answersWith = ans.filter((r) => r.citations.some((c) => c.sourceType === type)).length;
    return { type, citations, share: total ? citations / total : 0, answersWith, presence: ans.length ? answersWith / ans.length : 0 };
  });
  return { stats, totalCitations: total, answers: ans.length };
}

export function topDomains(rs: Response[], limit = 10) {
  const m = new Map<string, { domain: string; type: SourceType; count: number }>();
  for (const r of answered(rs))
    for (const c of r.citations) {
      const e = m.get(c.domain) ?? { domain: c.domain, type: c.sourceType, count: 0 };
      e.count++;
      m.set(c.domain, e);
    }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export function brandRates(rs: Response[], brandNames: string[], clientDomain: string, domains: Record<string, string>) {
  const ans = answered(rs);
  return brandNames.map((name) => {
    const mentions = ans.filter((r) => r.brandsMentioned.includes(name)).length;
    const dom = domains[name];
    const cites = ans.filter((r) => r.citations.some((c) => c.domain === dom)).length;
    return {
      name,
      isClient: dom === clientDomain,
      mentionRate: ans.length ? mentions / ans.length : 0,
      citationRate: ans.length ? cites / ans.length : 0,
      mentions,
      cites,
    };
  });
}

/** Gap = 1 - pages featuring client / pages featuring client or any competitor; 0.5 when nobody is featured. */
export function gapFor(rs: Response[], type: SourceType) {
  let client = 0;
  let any = 0;
  let unknown = 0;
  for (const r of answered(rs))
    for (const c of r.citations) {
      if (c.sourceType !== type) continue;
      if (c.featuresClient === null) {
        unknown++;
        continue;
      }
      if (c.featuresClient || c.featuresCompetitors.length) any++;
      if (c.featuresClient) client++;
    }
  if (type === "Competitor site") return { gap: 1, client: 0, any, unknown };
  if (type === "Client site") return { gap: 0, client, any, unknown };
  return { gap: any === 0 ? 0.5 : 1 - client / any, client, any, unknown };
}

function top3(rs: Response[]) {
  return new Set(
    sourceStats(rs)
      .stats.filter((s) => s.citations > 0)
      .sort((a, b) => b.share - a.share)
      .slice(0, 3)
      .map((s) => s.type),
  );
}

export interface Weights {
  intentValue: Record<Intent, number>;
  ease: Record<SourceType, number>;
}
export const DEFAULT_WEIGHTS: Weights = { intentValue: INTENT_VALUE, ease: EASE };

export interface Opportunity {
  key: string;
  intent: Intent;
  type: SourceType;
  share: number;
  citations: number;
  sliceCitations: number;
  gap: number;
  pagesClient: number;
  pagesAny: number;
  ease: number;
  intentValue: number;
  score: number;
  agreement: number;
  platformsUsed: number;
  stability: number | null;
  confidence: "Strong" | "Early";
  robust: boolean;
  action: string;
}

const EXCLUDED: SourceType[] = ["Client site", "Other"];

export function opportunities(rs: Response[], prompts: Prompt[], platforms: Platform[], weights: Weights = DEFAULT_WEIGHTS): Opportunity[] {
  const pm = new Map(prompts.map((p) => [p.id, p]));
  const list: Opportunity[] = [];
  for (const intent of INTENTS) {
    const slice = rs.filter((r) => inSlice(r, pm, { intent }));
    const { stats, totalCitations } = sourceStats(slice);
    const platTop = platforms.map((pl) => top3(slice.filter((r) => r.platform === pl)));
    const gem = platforms.includes("Gemini") ? [1, 2, 3].map((n) => top3(slice.filter((r) => r.platform === "Gemini" && r.repeatNo === n))) : null;
    for (const s of stats) {
      if (EXCLUDED.includes(s.type) || s.citations === 0) continue;
      const g = gapFor(slice, s.type);
      const agreement = platTop.filter((t) => t.has(s.type)).length;
      const stability = gem ? gem.filter((t) => t.has(s.type)).length : null;
      const iv = weights.intentValue[intent];
      const ease = weights.ease[s.type];
      const score = s.share * iv * g.gap * ease;
      const strong = agreement >= Math.ceil((platforms.length * 2) / 3) && (stability === null || stability >= 2) && totalCitations >= 20;
      list.push({
        key: `${intent}|${s.type}`,
        intent,
        type: s.type,
        share: s.share,
        citations: s.citations,
        sliceCitations: totalCitations,
        gap: g.gap,
        pagesClient: g.client,
        pagesAny: g.any,
        ease,
        intentValue: iv,
        score,
        agreement,
        platformsUsed: platforms.length,
        stability,
        confidence: strong ? "Strong" : "Early",
        robust: false,
        action: PITCH_MAP[s.type],
      });
    }
  }
  list.sort((a, b) => b.score - a.score);
  markRobust(list, rs, prompts, platforms, weights);
  return list;
}

/** Sensitivity check: move each weight one step; an item is robust if it stays in the top 3 every time. */
function markRobust(list: Opportunity[], rs: Response[], prompts: Prompt[], platforms: Platform[], w: Weights) {
  const base = list.slice(0, 3).map((o) => o.key);
  const variants: Weights[] = [];
  for (const i of INTENTS)
    for (const d of [-1, 1]) variants.push({ ...w, intentValue: { ...w.intentValue, [i]: Math.max(0.5, w.intentValue[i] + d) } });
  for (const t of SOURCE_TYPES)
    for (const d of [-0.2, 0.2]) variants.push({ ...w, ease: { ...w.ease, [t]: Math.min(1, Math.max(0.3, w.ease[t] + d)) } });
  const survive = new Map(base.map((k) => [k, true]));
  for (const v of variants) {
    const scored = list.map((o) => ({ key: o.key, s: o.share * v.intentValue[o.intent] * o.gap * v.ease[o.type] })).sort((a, b) => b.s - a.s);
    const top = new Set(scored.slice(0, 3).map((x) => x.key));
    for (const k of base) if (!top.has(k)) survive.set(k, false);
  }
  for (const o of list) o.robust = survive.get(o.key) === true;
}

export function heatmap(rs: Response[], prompts: Prompt[], platform?: Platform) {
  const pm = new Map(prompts.map((p) => [p.id, p]));
  return INTENTS.map((intent) => {
    const { stats, totalCitations } = sourceStats(rs.filter((r) => inSlice(r, pm, { intent, platform })));
    return { intent, totalCitations, cells: Object.fromEntries(stats.map((s) => [s.type, s.share])) as Record<SourceType, number> };
  });
}

export { PLATFORMS };
