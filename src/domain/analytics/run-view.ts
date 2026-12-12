/**
 * Everything the Results, Opportunities, Action plan and Pitch deck screens show,
 * computed only from one check's real answers and citations.
 */
import { STEPS } from "@/domain/plan/execution";
import type { Platform, Response, Run, SourceType } from "@/domain/types";
import { answered } from "./analytics";

export interface Group {
  id: string;
  name: string;
  short: string;
  types: SourceType[];
  angle: string;
  teams: string[];
}

/** Source types, grouped the way an agency team works on them. */
export const GROUPS: Group[] = [
  { id: "editorial", name: "Editorial and media", short: "Editorial", types: ["Editorial / Publisher", "News / PR"], angle: "Pitch an expert story or ask to be added to the list", teams: ["PR", "Content"] },
  { id: "video", name: "Video and social", short: "Video and social", types: ["Video", "Social"], angle: "Creator collaboration or the brand's own how-to video", teams: ["Video", "Social"] },
  { id: "community", name: "Community and Q&A", short: "Community", types: ["UGC / Forum"], angle: "Helpful answer from a disclosed brand expert", teams: ["Community"] },
  { id: "market", name: "Marketplaces and retailers", short: "Marketplaces", types: ["Marketplace"], angle: "Improve listing titles, attributes and reviews", teams: ["Marketplace", "SEO"] },
  { id: "competitor", name: "Competitor sites", short: "Competitor sites", types: ["Competitor site"], angle: "Study the page and publish a better answer on your site", teams: ["SEO", "Content"] },
  { id: "reference", name: "How-to and reference", short: "Reference", types: ["Reference", "Institutional"], angle: "Correct facts and add sourced content", teams: ["Content"] },
  { id: "other", name: "Other websites", short: "Other sites", types: ["Other"], angle: "Review the page and decide the approach", teams: ["Content"] },
];

export interface DomainRow {
  domain: string;
  citations: number;
  platforms: Platform[];
  prompts: number;
  /** The customer questions whose answers cited this site. */
  promptTexts: string[];
  clientPresent: boolean;
  rivals: string[];
  type: string;
}

export interface GroupRow extends Group {
  citations: number;
  share: number; // % of all citations
  platforms: Platform[];
  clientCites: number;
  score: number;
  domains: DomainRow[];
  steps: string[];
}

export interface PlatRow {
  platform: Platform;
  answers: number;
  client: number; // % naming client
  rivals: number; // % naming any competitor
  topRival: string;
}

export interface GapRow {
  prompt: string;
  answers: number;
  rivals: number;
  client: number;
}

export interface RunView {
  answers: number;
  citations: number;
  domains: number;
  client: { name: string; domain: string };
  brands: { name: string; rate: number; isClient: boolean }[];
  plat: PlatRow[];
  /** Platforms that returned at least one source link. */
  sourcedPlatforms: Platform[];
  groups: GroupRow[];
  own: { citations: number; platforms: Platform[] };
  gaps: GapRow[];
  repeat: DomainRow[];
  repeatMin: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function runView(rs: Response[], run: Run): RunView {
  const ans = answered(rs);
  const brandsSet = run.setup.brands;
  const clientB = brandsSet.find((b) => b.role === "client")!;
  const rivals = brandsSet.filter((b) => b.role === "competitor").map((b) => b.name);
  const pm = new Map(run.prompts.map((p) => [p.id, p.text]));
  const pctOf = (n: number, d: number) => (d ? r1((n / d) * 100) : 0);

  const brands = brandsSet
    .map((b) => ({ name: b.name, rate: pctOf(ans.filter((r) => r.brandsMentioned.includes(b.name)).length, ans.length), isClient: b.role === "client" }))
    .sort((a, b) => b.rate - a.rate);

  const plat: PlatRow[] = run.setup.platforms
    .map((p) => {
      const a = ans.filter((r) => r.platform === p);
      const counts = rivals.map((n) => [n, a.filter((r) => r.brandsMentioned.includes(n)).length] as const).sort((x, y) => y[1] - x[1]);
      return {
        platform: p,
        answers: a.length,
        client: pctOf(a.filter((r) => r.brandsMentioned.includes(clientB.name)).length, a.length),
        rivals: pctOf(a.filter((r) => rivals.some((n) => r.brandsMentioned.includes(n))).length, a.length),
        topRival: counts[0]?.[1] ? counts[0][0] : "—",
      };
    })
    .filter((p) => p.answers);

  const all = ans.flatMap((r) => r.citations.map((c) => ({ r, c })));
  const total = all.length;
  const sourcedPlatforms = [...new Set(all.map((x) => x.r.platform))];
  const reach = Math.max(1, sourcedPlatforms.length);
  const isClientCite = (c: (typeof all)[number]["c"]) => c.sourceType === "Client site" || c.featuresClient === true;

  const domainRows = (items: typeof all, type: string): DomainRow[] => {
    const m = new Map<string, { c: number; pl: Set<Platform>; pr: Set<string>; client: boolean; rivals: Set<string> }>();
    for (const { r, c } of items) {
      const e = m.get(c.domain) ?? { c: 0, pl: new Set(), pr: new Set(), client: false, rivals: new Set() };
      e.c++;
      e.pl.add(r.platform);
      e.pr.add(r.promptId);
      if (isClientCite(c)) e.client = true;
      c.featuresCompetitors?.forEach((x) => e.rivals.add(x));
      if (c.sourceType === "Competitor site") brandsSet.filter((b) => b.domain && c.domain.endsWith(b.domain) && b.role === "competitor").forEach((b) => e.rivals.add(b.name));
      m.set(c.domain, e);
    }
    return [...m].map(([domain, e]) => ({ domain, citations: e.c, platforms: [...e.pl], prompts: e.pr.size, promptTexts: [...e.pr].map((id) => pm.get(id) ?? id), clientPresent: e.client, rivals: [...e.rivals], type })).sort((a, b) => b.citations - a.citations);
  };

  const groups: GroupRow[] = GROUPS.map((g) => {
    const items = all.filter((x) => g.types.includes(x.c.sourceType));
    const platforms = [...new Set(items.map((x) => x.r.platform))];
    const clientCites = items.filter((x) => isClientCite(x.c)).length;
    const share = pctOf(items.length, total);
    const score = items.length ? r1(share * (platforms.length / reach) * (1 - clientCites / items.length)) : 0;
    return { ...g, citations: items.length, share, platforms, clientCites, score, domains: domainRows(items, g.short), steps: STEPS[g.types[0]] };
  })
    .filter((g) => g.citations)
    .sort((a, b) => b.score - a.score);

  const ownItems = all.filter((x) => x.c.sourceType === "Client site");
  const gaps: GapRow[] = run.prompts
    .map((p) => {
      const a = ans.filter((r) => r.promptId === p.id);
      return { prompt: pm.get(p.id) ?? p.id, answers: a.length, rivals: a.filter((r) => rivals.some((n) => r.brandsMentioned.includes(n))).length, client: a.filter((r) => r.brandsMentioned.includes(clientB.name)).length };
    })
    .filter((g) => g.answers && g.rivals > g.client)
    .sort((a, b) => b.rivals - b.client - (a.rivals - a.client));

  const repeatMin = Math.max(2, Math.ceil(reach / 2));
  const repeat = domainRows(all, "")
    .filter((d) => d.platforms.length >= repeatMin)
    .map((d) => ({ ...d, type: groups.find((g) => g.domains.some((x) => x.domain === d.domain))?.short ?? "" }))
    .sort((a, b) => b.platforms.length - a.platforms.length || b.citations - a.citations);

  return {
    answers: ans.length,
    citations: total,
    domains: new Set(all.map((x) => x.c.domain)).size,
    client: { name: clientB.name, domain: clientB.domain },
    brands,
    plat,
    sourcedPlatforms,
    groups,
    own: { citations: ownItems.length, platforms: [...new Set(ownItems.map((x) => x.r.platform))] },
    gaps,
    repeat,
    repeatMin,
  };
}
