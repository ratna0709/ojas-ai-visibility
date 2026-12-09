/**
 * What a cited page is built like: a fixed list of yes/no features read from its HTML
 * (prices shown, pros and cons, FAQ, a recent date...). Stored on each citation, so the
 * Patterns view can say what the pages AI cites have in common. Pure and rule-based.
 */
import type { Brand } from "@/domain/types";

export const PAGE_FEATURES = {
  listicle: "Is a ranked or \"best of\" list",
  multiBrand: "Names three or more tracked brands",
  prices: "Shows prices",
  prosCons: "Gives pros and cons",
  comparison: "Has a comparison table",
  faq: "Has an FAQ or Q&A block",
  howTo: "Gives step-by-step instructions",
  questionTitle: "Title is the question people ask",
  fresh: "Updated within the last 12 months",
  author: "Names its author",
  reviews: "Shows ratings or review counts",
  longForm: "Is long (1,500+ words)",
  video: "Has a video on the page",
  images: "Has eight or more images",
} as const;
export type PageFeature = keyof typeof PAGE_FEATURES;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

/** Latest date the page states about itself (published or modified), if any. */
function statedDate(html: string): Date | undefined {
  const dates: number[] = [];
  const res = [
    /(?:article:modified_time|article:published_time|og:updated_time|last-modified|date)["'][^>]*content=["']([^"']+)["']/gi,
    /"(?:dateModified|datePublished)"\s*:\s*"([^"]+)"/gi,
    /<time[^>]+datetime=["']([^"']+)["']/gi,
  ];
  for (const re of res) for (const m of html.matchAll(re)) {
    const t = Date.parse(m[1]);
    if (!Number.isNaN(t)) dates.push(t);
  }
  return dates.length ? new Date(Math.max(...dates)) : undefined;
}

export function pageFeatures(page: { html: string; text: string; title: string }, brands: Brand[], now = new Date()): PageFeature[] {
  const { html, text, title } = page;
  const t = title.toLowerCase();
  const has: Record<PageFeature, boolean> = {
    listicle: /\b(\d+\s+best|best\s+\d+|top\s+\d+|best\b.*\b(of|for|in)\b)/.test(t),
    multiBrand: brands.filter((b) => [b.name, ...b.aliases].filter((n) => n && n.trim().length > 1).some((n) => new RegExp(`\\b${esc(n.trim())}\\b`, "i").test(text))).length >= 3,
    prices: count(text, /(?:[$£€₹]|Rs\.?\s?|INR\s?|USD\s?)\s?\d[\d,]*(?:\.\d{1,2})?/g) >= 3,
    prosCons: /\bpros\b[\s\S]{0,400}\bcons\b/i.test(text) || /\b(what we like|what we don.t like|reasons to buy|reasons to avoid)\b/i.test(text),
    comparison: /<table[\s>]/i.test(html) && count(html, /<tr[\s>]/gi) >= 4,
    faq: /"@type"\s*:\s*"FAQPage"/.test(html) || /\b(frequently asked questions|faqs?)\b/i.test(text),
    howTo: /"@type"\s*:\s*"HowTo"/.test(html) || /^how to\b/.test(t) || count(text, /\bstep\s+\d+\b/gi) >= 3,
    questionTitle: /\?\s*$/.test(title.split(/\s[|–-]\s/)[0].trim()) || /^(how|what|which|where|when|why|is|are|can|do|does|should)\b/.test(t),
    fresh: (() => {
      const d = statedDate(html);
      return d ? now.getTime() - d.getTime() < 365 * 24 * 60 * 60 * 1000 && d.getTime() <= now.getTime() + 86_400_000 : new RegExp(`\\b${now.getFullYear()}\\b`).test(title);
    })(),
    author: /(?:name|property)=["'](?:author|article:author)["']/i.test(html) || /"author"\s*:\s*[{[]/.test(html),
    reviews: /"aggregateRating"/.test(html) || /\b\d[\d,]*\s+(?:reviews|ratings)\b/i.test(text),
    longForm: text.split(/\s+/).length >= 1500,
    video: /<video[\s>]|youtube\.com\/embed|player\.vimeo\.com|"@type"\s*:\s*"VideoObject"/i.test(html),
    images: count(html, /<img[\s>]/gi) >= 8,
  };
  return (Object.keys(has) as PageFeature[]).filter((k) => has[k]);
}
