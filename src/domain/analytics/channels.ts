/**
 * Citations split by channel: the places a brand team actually works on
 * (Instagram, YouTube, Reddit, AI listicles...), read from each cited link.
 */
import type { Citation, Platform, Response } from "@/domain/types";

export const CHANNELS = [
  "Instagram",
  "YouTube",
  "Reddit",
  "AI listicles",
  "Quora",
  "Pinterest",
  "Facebook",
  "Other social",
  "Marketplaces",
  "Competitor sites",
  "Your site",
  "Other websites",
] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_HINT: Record<Channel, string> = {
  Instagram: "Posts and reels AI quotes: creator collabs, styled posts with clear captions",
  YouTube: "Videos AI quotes: reviews, try-ons, how-to videos naming the brand",
  Reddit: "Threads AI quotes: genuine answers in relevant subreddits",
  "AI listicles": "\"Best / top N\" list articles: pitch to be added to them",
  Quora: "Answers AI quotes: helpful, honest answers to the same questions",
  Pinterest: "Pins AI quotes: product pins with descriptive titles",
  Facebook: "Pages and groups AI quotes",
  "Other social": "X, LinkedIn, TikTok and similar",
  Marketplaces: "Myntra, Amazon, Flipkart, Ajio...: listing titles and reviews",
  "Competitor sites": "Competitors' own pages AI trusts",
  "Your site": "Your own pages AI cites",
  "Other websites": "Blogs, guides, institutions and other sites",
};

const host = (c: Citation) => (c.domain || "").toLowerCase().replace(/^www\./, "");
const is = (h: string, d: string) => h === d || h.endsWith("." + d);
const LISTICLE = /\b(best|top[\s-]?\d+|\d+[\s-](best|top|must[\s-]have)|top[\s-](picks|brands|sarees|places)|brands to|list of|must[\s-]have|ranked)\b/i;

export function channelOf(c: Citation): Channel {
  const h = host(c);
  if (is(h, "instagram.com")) return "Instagram";
  if (is(h, "youtube.com") || is(h, "youtu.be")) return "YouTube";
  if (is(h, "reddit.com")) return "Reddit";
  if (is(h, "quora.com")) return "Quora";
  if (/(^|\.)pinterest\.[a-z.]+$/.test(h) || is(h, "pin.it")) return "Pinterest";
  if (is(h, "facebook.com") || is(h, "fb.com")) return "Facebook";
  if (["x.com", "twitter.com", "linkedin.com", "tiktok.com", "threads.net"].some((d) => is(h, d))) return "Other social";
  if (c.sourceType === "Client site") return "Your site";
  if (c.sourceType === "Competitor site") return "Competitor sites";
  let path = "";
  try {
    path = decodeURIComponent(new URL(c.url).pathname).replace(/[-_/]+/g, " ");
  } catch {
    /* keep empty */
  }
  if (LISTICLE.test(path) || LISTICLE.test(c.title || "")) return "AI listicles";
  if (c.sourceType === "Marketplace") return "Marketplaces";
  return "Other websites";
}

export interface ChannelRow {
  channel: Channel;
  citations: number;
  share: number;
  answers: number;
  clientOnPage: number;
  platforms: Platform[];
  examples: { url: string; title: string }[];
}

export function channelStats(rs: Response[]): ChannelRow[] {
  const total = rs.reduce((s, r) => s + r.citations.length, 0);
  const rows = new Map<Channel, ChannelRow & { seen: Set<string>; ans: Set<string> }>();
  for (const r of rs)
    for (const c of r.citations) {
      const ch = channelOf(c);
      const row = rows.get(ch) ?? { channel: ch, citations: 0, share: 0, answers: 0, clientOnPage: 0, platforms: [], examples: [], seen: new Set(), ans: new Set() };
      row.citations++;
      row.ans.add(r.id);
      if (c.featuresClient) row.clientOnPage++;
      if (!row.platforms.includes(r.platform)) row.platforms.push(r.platform);
      if (!row.seen.has(c.url) && row.examples.length < 3) row.examples.push({ url: c.url, title: c.title && c.title !== c.url ? c.title : c.url });
      row.seen.add(c.url);
      rows.set(ch, row);
    }
  return CHANNELS.map((ch) => rows.get(ch) ?? { channel: ch, citations: 0, share: 0, answers: 0, clientOnPage: 0, platforms: [], examples: [], seen: new Set<string>(), ans: new Set<string>() }).map(({ seen: _s, ans, ...row }) => ({
    ...row,
    answers: ans.size,
    share: total ? row.citations / total : 0,
  }));
}
