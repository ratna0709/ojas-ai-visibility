/**
 * Execution: one blueprint per website type, built only from what this run measured.
 * Targets are real cited pages that feature a competitor and not the client; the brief is
 * the pattern those pages share. Nothing here is invented: no publisher lists, no forecasts.
 */
import { PITCH_MAP, answered, sourceStats } from "@/domain/analytics/analytics";
import { citedPages, normalizeUrl, type CitedPage } from "@/domain/analytics/cited-pages";
import { patterns, type PatternRow } from "@/domain/analytics/patterns";
import type { Brand, Prompt, Response, SourceType } from "@/domain/types";

/** Types where the work is on someone else's page. Own and competitor sites are handled as own-site work. */
export const STEPS: Record<SourceType, string[]> = {
  "Editorial / Publisher": ["Find the writer or editor of each target page", "Send a short pitch with what makes the brand worth adding, plus a sample if useful", "Follow up once after a week", "When added, note the date so the next check can be compared"],
  "UGC / Forum": ["Read each target thread and the community rules", "Answer the question helpfully from a disclosed brand or staff account", "Do not post from fake accounts or ask for upvotes", "Note the date of each reply"],
  Video: ["List the creators behind the target videos", "Offer product for an honest review or a how-to collaboration", "Publish the brand's own video answering the same question", "Note publish dates"],
  Marketplace: ["Check the brand is listed on each target marketplace page or category", "Bring titles, images and specifications up to the pattern below", "Ask recent buyers for reviews through the marketplace's own tools", "Note the date of each change"],
  "Competitor site": ["List the questions these competitor pages answer", "Write the brand's own page for each question, built to the pattern below", "Link the new pages from the menu and related pages", "Note publish dates"],
  "Client site": ["Keep the cited pages fresh: update facts, prices and dates", "Add what the pattern below shows is missing", "Add the same build to nearby pages that are not cited yet", "Note the date of each change"],
  Reference: ["Check what each reference page says about the brand and category", "Correct facts through the site's own editing process, with sources", "Never write promotional text on reference sites", "Note the date of each change"],
  "News / PR": ["List the outlets and reporters behind the target stories", "Offer a real story: launch, data or founder interview", "Share the published piece on the brand's own channels", "Note publish dates"],
  Social: ["List the accounts behind the target posts", "Post the brand's own answer to the same question", "Work with creators who already cover the category", "Note post dates"],
  Institutional: ["List the bodies behind the target pages", "Check which memberships or certifications the brand qualifies for", "Apply, and ask to be listed in the member directory", "Note the date of each listing"],
  Other: ["Open each target page and decide what kind of site it is", "Move it to the right website type in Results", "Plan the work under that type"],
};

export interface TargetPage {
  url: string;
  domain: string;
  title: string;
  answers: number;
  share: number;
  competitors: string[];
  /** The questions whose answers cite this page. */
  prompts: string[];
}

export interface Blueprint {
  type: SourceType;
  action: string;
  citations: number;
  share: number;
  /** Distinct cited pages of this type, how many were read, and how many feature the client. */
  pages: number;
  read: number;
  withClient: number;
  targets: TargetPage[];
  /** What a page of this type that AI cites usually has (40%+ of the pages read). */
  brief: PatternRow[];
  /** Questions that most often cite this type. */
  prompts: string[];
  steps: string[];
  kpi: string;
}

export function blueprints(rs: Response[], prompts: Prompt[], brands: Brand[]): Blueprint[] {
  const client = brands.find((b) => b.role === "client");
  const pm = new Map(prompts.map((p) => [p.id, p.text]));
  const pages = citedPages(rs, prompts, brands);
  const pats = new Map(patterns(rs).map((p) => [p.type, p]));
  const stats = sourceStats(rs).stats.filter((s) => s.citations > 0);

  // Which questions cite which page / type.
  const byPage = new Map<string, Set<string>>();
  const byType = new Map<SourceType, Map<string, number>>();
  for (const r of answered(rs)) {
    const text = pm.get(r.promptId);
    if (!text) continue;
    for (const c of r.citations) {
      const k = normalizeUrl(c.url);
      byPage.set(k, (byPage.get(k) ?? new Set()).add(text));
      const t = byType.get(c.sourceType) ?? new Map<string, number>();
      t.set(text, (t.get(text) ?? 0) + 1);
      byType.set(c.sourceType, t);
    }
  }

  return stats
    .sort((a, b) => b.share - a.share)
    .map((s) => {
      const mine = pages.filter((p) => p.sourceType === s.type);
      const own = s.type === "Client site" || s.type === "Competitor site";
      // On someone else's site: pages with a competitor and without the client. Competitor sites: every page is a gap to answer on our own site.
      const gaps: CitedPage[] = s.type === "Competitor site" ? mine : s.type === "Client site" ? [] : mine.filter((p) => p.gap);
      const targets = gaps.slice(0, 10).map((p) => ({ url: p.url, domain: p.domain, title: p.title, answers: p.answers, share: p.share, competitors: p.competitors, prompts: [...(byPage.get(p.url) ?? [])] }));
      const pat = pats.get(s.type);
      const name = client?.name ?? "the client";
      return {
        type: s.type,
        action: PITCH_MAP[s.type],
        citations: s.citations,
        share: s.share,
        pages: mine.length,
        read: mine.filter((p) => p.featuresClient !== null).length,
        withClient: mine.filter((p) => p.featuresClient).length,
        targets,
        brief: (pat?.rows ?? []).filter((r) => r.share.value >= 0.4),
        prompts: [...(byType.get(s.type) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t),
        steps: STEPS[s.type],
        kpi: own
          ? `${name}'s own pages cited for these questions in the next check (now ${s.type === "Client site" ? mine.length : 0})`
          : `${name} named on the ${targets.length} target page${targets.length === 1 ? "" : "s"} (now 0), then named in the answers that cite them`,
      };
    });
}
