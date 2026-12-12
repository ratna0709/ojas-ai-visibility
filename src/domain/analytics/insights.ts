/**
 * Plain-language insights for one check, built only from its real answers and citations.
 * Used by the Insights step and the top of Citation analysis.
 */
import type { Response, Run } from "@/domain/types";
import { answered, brandRates, topDomains } from "./analytics";
import { channelStats } from "./channels";
import { citedPages } from "./cited-pages";
import { untrackedBrands } from "./untracked-brands";

const pc = (x: number) => `${Math.round(x * 100)}%`;
const SOCIAL = ["Instagram", "YouTube", "Reddit", "Pinterest", "Quora", "Facebook", "Other social"];

export interface Signal {
  title: string;
  text: string;
}

export interface Insights {
  answers: number;
  points: string[];
  strong: Signal;
  gap: Signal;
  opportunity: Signal;
  next: string[];
}

export function buildInsights(rs: Response[], run: Run): Insights {
  const ans = answered(rs);
  const client = run.setup.brands.find((b) => b.role === "client")!;
  const doms = Object.fromEntries(run.setup.brands.map((b) => [b.name, b.domain]));
  const brands = brandRates(rs, run.setup.brands.map((b) => b.name), client.domain, doms);
  const me = brands.find((b) => b.isClient);
  const rivals = brands.filter((b) => !b.isClient).sort((a, b) => b.mentionRate - a.mentionRate);
  const lead = rivals.find((b) => b.mentions);
  const channels = channelStats(rs).filter((c) => c.citations).sort((a, b) => b.citations - a.citations);
  const social = channels.filter((c) => SOCIAL.includes(c.channel));
  const domains = topDomains(rs, 5);
  const pages = citedPages(rs, run.prompts, run.setup.brands);
  const gapPage = pages.find((p) => p.gap);
  const untracked = untrackedBrands(rs, run.setup.brands);
  const byPlatform = run.setup.platforms
    .map((pl) => {
      const a = ans.filter((r) => r.platform === pl);
      return { pl, n: a.length, named: a.filter((r) => r.brandsMentioned.includes(client.name)).length };
    })
    .filter((x) => x.n);
  const bestPl = [...byPlatform].sort((a, b) => b.named / b.n - a.named / a.n)[0];

  const points: string[] = [];
  if (ans.length) {
    points.push(me?.mentions ? `${client.name} is named in ${pc(me.mentionRate)} of answers (${me.mentions} of ${ans.length}).` : `${client.name} is not named in any of the ${ans.length} AI answers yet.`);
    if (lead) points.push(`${lead.name} leads the competitors, named in ${pc(lead.mentionRate)} of answers.`);
    if (channels.length) points.push(`AI's sources come mostly from ${channels.slice(0, 3).map((c) => `${c.channel.toLowerCase()} (${pc(c.share)})`).join(", ")}.`);
    if (social.length) points.push(`Social and video show up too: ${social.map((c) => `${c.channel} ${c.citations}`).join(", ")} citations.`);
    if (domains[0]) points.push(`Most cited website: ${domains[0].domain} (${domains[0].count} citations).`);
    if (gapPage) points.push(`First page to get onto: ${gapPage.domain}, which features ${gapPage.competitors.join(", ")} but not ${client.name}.`);
    if (untracked[0]) points.push(`${untracked[0].name} is named in ${untracked[0].answers} answers but isn't tracked: consider adding it as a competitor.`);
  }

  const strong: Signal = me?.mentions
    ? { title: "Existing presence", text: `${client.name} appears in ${me.mentions} of ${ans.length} answers${bestPl?.named ? `, strongest on ${bestPl.pl} (${bestPl.named} of ${bestPl.n})` : ""}.` }
    : me?.cites
      ? { title: "Your site is cited", text: `${client.domain} is used as a source in ${me.cites} answers, even where the brand isn't named.` }
      : { title: "Clean starting point", text: `No AI answer names ${client.name} yet, so every gain from here is measurable against this check.` };

  const gap: Signal = lead
    ? { title: "Competitor visibility", text: `${lead.name} is named in ${pc(lead.mentionRate)} of answers vs ${pc(me?.mentionRate ?? 0)} for ${client.name}.${rivals[1]?.mentions ? ` ${rivals[1].name} follows at ${pc(rivals[1].mentionRate)}.` : ""}` }
    : { title: "Category without leaders", text: "None of the tracked competitors is named often: AI recommends marketplaces and other brands instead." };

  const opportunity: Signal = gapPage
    ? { title: "Pages to get onto", text: `${pages.filter((p) => p.gap).length} cited pages feature a competitor but not ${client.name}. Start with ${gapPage.domain}.` }
    : channels[0]
      ? { title: "Source mix", text: `Most citations come from ${channels[0].channel.toLowerCase()}. Getting listed there is the quickest route into AI answers.` }
      : { title: "Add sourced platforms", text: "Import ChatGPT or Perplexity answers with their links to see which sources AI trusts." };

  const next: string[] = [];
  if (domains.length) next.push(`Which pages on ${domains.slice(0, 3).map((d) => d.domain).join(", ")} does the AI cite, and can ${client.name} be featured there?`);
  if (social.length) next.push(`Which ${social.map((c) => c.channel).join(" / ")} creators or threads are cited, and would they feature ${client.name}?`);
  else next.push("Would adding Perplexity or AI Overview bring in Instagram, YouTube and Reddit sources?");
  if (lead) next.push(`Which questions name ${lead.name} but not ${client.name}? (see Recommendations)`);
  if (untracked[0]) next.push(`Should ${untracked.slice(0, 2).map((u) => u.name).join(" and ")} be tracked as competitors?`);

  return { answers: ans.length, points, strong, gap, opportunity, next };
}
