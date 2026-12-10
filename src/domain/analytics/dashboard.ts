/**
 * AI visibility dashboard for one check: the client's visibility score, mentions, citations
 * and cited pages, split by AI platform and by intent, plus each prompt's result.
 * Every rate is a share of answered responses with its 95% range (Wilson), so a small
 * sample is shown as uncertain rather than as a precise number. Pure: rules only.
 */
import type { Brand, Intent, Platform, Prompt, Response } from "@/domain/types";
import { INTENTS } from "@/domain/types";
import { answered } from "./analytics";
import { brandMetrics, insightsOf } from "./brand-metrics";
import { wilson, type Rate } from "./stats";

export interface PlatformRow {
  platform: Platform;
  answers: number;
  visibility: Rate;
  mentions: number;
  citations: number;
}

export interface PromptRow {
  id: string;
  text: string;
  intent: Intent;
  patternId?: string;
  bucket?: string;
  stage?: string;
  answers: number;
  visibility: Rate;
  /** Platforms where at least one answer named the client. */
  platforms: Platform[];
  clientCited: boolean;
  /** Tracked brands named most in this prompt's answers. */
  topBrands: string[];
  /** Per platform: answers and how many named the client (for filtering). */
  perPlatform: { platform: Platform; answers: number; named: number; cited: boolean }[];
}

export interface Dashboard {
  answers: number;
  /** Share of answers naming the client, 0-1, with range. Score = round(value * 100). */
  visibility: Rate;
  score: number;
  mentions: number;
  /** Times the client's own site is cited as a source, and distinct pages cited. */
  citations: number;
  citedPages: { url: string; count: number }[];
  /** Answers citing any source, and citations overall (for context). */
  totalCitations: number;
  byPlatform: PlatformRow[];
  byIntent: { intent: Intent; answers: number; visibility: Rate }[];
  brands: { name: string; isClient: boolean; visibility: Rate; shareOfVoice: number; mentions: number }[];
  prompts: PromptRow[];
}

const onDomain = (d: string, root: string) => !!root && (d === root || d.endsWith("." + root));

export function dashboard(rs: Response[], prompts: Prompt[], brands: Brand[]): Dashboard {
  const client = brands.find((b) => b.role === "client");
  const root = (client?.domain ?? "").replace(/^www\./, "").toLowerCase();
  const branded = new Set(prompts.filter((p) => p.branded).map((p) => p.id));
  const ans = answered(rs).filter((r) => !branded.has(r.promptId));
  const named = (r: Response) => !!client && insightsOf(r, brands).some((i) => i.brand === client.name);
  const clientCites = (r: Response) => r.citations.filter((c) => onDomain(c.domain.toLowerCase(), root));

  const hits = ans.filter(named);
  const pageCount = new Map<string, number>();
  let citations = 0;
  for (const r of ans)
    for (const c of clientCites(r)) {
      citations++;
      pageCount.set(c.url, (pageCount.get(c.url) ?? 0) + 1);
    }

  const platforms = [...new Set(ans.map((r) => r.platform))];
  const byPlatform = platforms
    .map((platform) => {
      const sub = ans.filter((r) => r.platform === platform);
      const h = sub.filter(named).length;
      return { platform, answers: sub.length, visibility: wilson(h, sub.length), mentions: h, citations: sub.reduce((s, r) => s + clientCites(r).length, 0) };
    })
    .sort((a, b) => b.visibility.value - a.visibility.value);

  const byPrompt = new Map(prompts.map((p) => [p.id, p]));
  const byIntent = INTENTS.map((intent) => {
    const sub = ans.filter((r) => byPrompt.get(r.promptId)?.intent === intent);
    return { intent, answers: sub.length, visibility: wilson(sub.filter(named).length, sub.length) };
  }).filter((x) => x.answers > 0);

  const promptRows: PromptRow[] = prompts
    .filter((p) => !p.branded)
    .map((p) => {
      const sub = ans.filter((r) => r.promptId === p.id);
      const counts = new Map<string, number>();
      for (const r of sub) for (const i of insightsOf(r, brands)) counts.set(i.brand, (counts.get(i.brand) ?? 0) + 1);
      return {
        id: p.id,
        text: p.text,
        intent: p.intent,
        patternId: p.patternId,
        bucket: p.tags?.bucket,
        stage: p.tags?.stage,
        answers: sub.length,
        visibility: wilson(sub.filter(named).length, sub.length),
        platforms: [...new Set(sub.filter(named).map((r) => r.platform))],
        clientCited: sub.some((r) => clientCites(r).length > 0),
        topBrands: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([b]) => b),
        perPlatform: [...new Set(sub.map((r) => r.platform))].map((platform) => {
          const ps = sub.filter((r) => r.platform === platform);
          return { platform, answers: ps.length, named: ps.filter(named).length, cited: ps.some((r) => clientCites(r).length > 0) };
        }),
      };
    });

  const visibility = wilson(hits.length, ans.length);
  return {
    answers: ans.length,
    visibility,
    score: Math.round(visibility.value * 100),
    mentions: hits.length,
    citations,
    citedPages: [...pageCount].sort((a, b) => b[1] - a[1]).map(([url, count]) => ({ url, count })),
    totalCitations: ans.reduce((s, r) => s + r.citations.length, 0),
    byPlatform,
    byIntent,
    brands: brandMetrics(rs, brands, prompts)
      .map((m) => ({ name: m.name, isClient: m.isClient, visibility: m.visibility, shareOfVoice: m.shareOfVoice, mentions: m.mentions }))
      .sort((a, b) => b.visibility.value - a.visibility.value),
    prompts: promptRows,
  };
}
