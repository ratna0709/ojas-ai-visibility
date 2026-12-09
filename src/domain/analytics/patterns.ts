/**
 * Patterns: what the pages AI cites have in common, per website type. A dashboard that
 * stops at "Editorial is 57% of citations" says where to look; this says what those pages
 * are built like. A shared pattern is a lead, not proof that it causes the citation.
 */
import { PAGE_FEATURES, type PageFeature } from "@/domain/analysis/page-features";
import { SOURCE_TYPES, type Response, type SourceType } from "@/domain/types";
import { answered } from "./analytics";
import { normalizeUrl } from "./cited-pages";
import { wilson, type Rate } from "./stats";

export type PatternLevel = "Strong pattern" | "Emerging" | "Hypothesis";
/** Fewer pages than this cannot support the word "pattern", whatever the share. */
export const MIN_PAGES = 5;

export interface PatternRow {
  feature: PageFeature;
  label: string;
  pages: number;
  share: Rate;
  level: PatternLevel;
}

export interface TypePattern {
  type: SourceType;
  /** Distinct pages of this type cited, and how many of them could be opened and read. */
  cited: number;
  read: number;
  citations: number;
  sites: string[];
  rows: PatternRow[];
}

export const levelOf = (share: number, pages: number): PatternLevel => (pages < MIN_PAGES ? "Hypothesis" : share >= 0.7 ? "Strong pattern" : share >= 0.4 ? "Emerging" : "Hypothesis");

export function patterns(rs: Response[]): TypePattern[] {
  const by = new Map<SourceType, Map<string, { domain: string; features?: string[]; n: number }>>();
  for (const r of answered(rs))
    for (const c of r.citations) {
      const pages = by.get(c.sourceType) ?? new Map();
      by.set(c.sourceType, pages);
      const key = normalizeUrl(c.url);
      const p = pages.get(key) ?? { domain: c.domain, n: 0 };
      p.n++;
      if (c.features) p.features = c.features;
      pages.set(key, p);
    }
  return SOURCE_TYPES.filter((t) => by.has(t))
    .map((type) => {
      const pages = [...by.get(type)!.values()];
      const read = pages.filter((p) => p.features);
      const siteCount = new Map<string, number>();
      for (const p of pages) siteCount.set(p.domain, (siteCount.get(p.domain) ?? 0) + p.n);
      const rows = (Object.keys(PAGE_FEATURES) as PageFeature[])
        .map((feature) => {
          const n = read.filter((p) => p.features!.includes(feature)).length;
          const share = wilson(n, read.length);
          return { feature, label: PAGE_FEATURES[feature], pages: n, share, level: levelOf(share.value, read.length) };
        })
        .filter((row) => row.pages > 0)
        .sort((a, b) => b.share.value - a.share.value);
      return {
        type,
        cited: pages.length,
        read: read.length,
        citations: pages.reduce((s, p) => s + p.n, 0),
        sites: [...siteCount.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d),
        rows,
      };
    })
    .sort((a, b) => b.citations - a.citations);
}

export interface GapRow {
  feature: PageFeature;
  label: string;
  share: number;
  /** Whether any of the client's own pages we read has it. */
  client: "Present" | "Missing";
}

/** The pattern elements (40%+ of read pages) set against the client's own pages. */
export function patternGap(p: TypePattern, clientFeatures: string[] | null): GapRow[] {
  if (!clientFeatures) return [];
  return p.rows.filter((r) => r.share.value >= 0.4).map((r) => ({ feature: r.feature, label: r.label, share: r.share.value, client: clientFeatures.includes(r.feature) ? "Present" : "Missing" }));
}
