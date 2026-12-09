/**
 * Every page the AI answers cite, merged across answers: how often, on which platforms and
 * kinds of question, and which tracked brands it features. Shows the exact pages to win:
 * those cited often that feature competitors but not the client.
 */
import type { Brand, Intent, Platform, Prompt, Response, SourceType } from "@/domain/types";
import { answered } from "./analytics";

export interface CitedPage {
  url: string; // normalised, used as the key
  domain: string;
  title: string;
  sourceType: SourceType;
  citations: number; // times cited
  answers: number; // answers citing it
  share: number; // of all answers analysed
  platforms: Platform[];
  intents: Intent[];
  avgPosition: number; // mean citation position (1 = first source)
  /** true / false when the page was checked, null when it could not be fetched. */
  featuresClient: boolean | null;
  competitors: string[];
  /** Brands named in the answers that cite this page. */
  namedAlongside: string[];
  /** Cited often, features a competitor, not the client: a page to get onto. */
  gap: boolean;
}

const TRACKING = /^(utm_|gclid$|fbclid$|msclkid$|ref$|ref_src$|srsltid$|si$|igshid$)/i;

/** Same page, same key: lower-case host without www, no tracking parameters, fragment or trailing slash. */
export function normalizeUrl(raw: string) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? "?" + new URLSearchParams(params).toString() : "";
    const path = u.pathname.replace(/\/+$/, "") || "";
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${path}${query}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function citedPages(rs: Response[], prompts: Prompt[], brands: Brand[]): CitedPage[] {
  const ans = answered(rs);
  const pm = new Map(prompts.map((p) => [p.id, p]));
  const client = brands.find((b) => b.role === "client");
  type Acc = Omit<CitedPage, "share" | "avgPosition" | "platforms" | "intents" | "competitors" | "namedAlongside" | "gap"> & {
    posSum: number;
    platforms: Set<Platform>;
    intents: Set<Intent>;
    competitors: Set<string>;
    named: Set<string>;
    answerIds: Set<string>;
    checked: boolean;
  };
  const m = new Map<string, Acc>();
  for (const r of ans) {
    const intent = pm.get(r.promptId)?.intent;
    for (const c of r.citations) {
      const key = normalizeUrl(c.url);
      let a = m.get(key);
      if (!a) {
        a = { url: key, domain: c.domain, title: c.title && c.title !== c.url ? c.title : key, sourceType: c.sourceType, citations: 0, answers: 0, featuresClient: null, posSum: 0, platforms: new Set(), intents: new Set(), competitors: new Set(), named: new Set(), answerIds: new Set(), checked: false };
        m.set(key, a);
      }
      a.citations++;
      a.posSum += c.position;
      a.answerIds.add(r.id);
      a.platforms.add(r.platform);
      if (intent) a.intents.add(intent);
      if (c.featuresClient !== null) {
        a.checked = true;
        a.featuresClient = a.featuresClient === true || c.featuresClient;
      }
      c.featuresCompetitors.forEach((x) => a.competitors.add(x));
      r.brandsMentioned.forEach((x) => a.named.add(x));
    }
  }
  const pages = [...m.values()].map((a) => {
    const competitors = [...a.competitors];
    const featuresClient = a.checked ? a.featuresClient : null;
    const isClientSite = !!client && (a.domain === client.domain || a.domain.endsWith("." + client.domain));
    return {
      url: a.url,
      domain: a.domain,
      title: a.title,
      sourceType: a.sourceType,
      citations: a.citations,
      answers: a.answerIds.size,
      share: ans.length ? a.answerIds.size / ans.length : 0,
      platforms: [...a.platforms],
      intents: [...a.intents],
      avgPosition: +(a.posSum / a.citations).toFixed(1),
      featuresClient,
      competitors,
      namedAlongside: [...a.named],
      gap: !isClientSite && featuresClient === false && competitors.length > 0,
    };
  });
  return pages.sort((x, y) => y.answers - x.answers || x.avgPosition - y.avgPosition);
}
