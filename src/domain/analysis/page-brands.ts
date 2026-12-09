/**
 * What a cited page says: its readable text and title from the HTML, and which tracked
 * brands it names. Pure, so it can be tested without the network (server/pages fetches).
 */
import type { Brand, SourceType } from "@/domain/types";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e] ?? (e[0] === "#" && !Number.isNaN(Number(e.slice(1))) ? String.fromCodePoint(Number(e.slice(1))) : m));

const meta = (html: string, name: string) =>
  new RegExp(`<meta[^>]+(?:property|name)=["']${esc(name)}["'][^>]*content=["']([^"']*)["']`, "i").exec(html)?.[1] ??
  new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc(name)}["']`, "i").exec(html)?.[1];

export function pageTitle(html: string) {
  const t = meta(html, "og:title") ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  return decode(t).replace(/\s+/g, " ").trim().slice(0, 200);
}

/** Visible text of a page: no scripts, styles or tags. */
export function pageText(html: string) {
  return decode(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Where a page-level redirect points (meta refresh or a "url=" style interstitial), if any. */
export function htmlRedirect(html: string): string | undefined {
  const m = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"'>\s]+)/i.exec(html);
  return m ? decode(m[1]) : undefined;
}

/** Tracked brands named on the page, as whole words (name or alias). */
export function brandsOnPage(text: string, brands: Brand[]) {
  const named = (b: Brand) => [b.name, ...b.aliases].filter((n) => n && n.trim().length > 1).some((n) => new RegExp(`\\b${esc(n.trim())}\\b`, "i").test(text));
  const client = brands.find((b) => b.role === "client");
  return {
    featuresClient: client ? named(client) : false,
    competitors: brands.filter((b) => b.role === "competitor" && named(b)).map((b) => b.name),
  };
}

/**
 * Website type from the page itself, for sites not in the dictionary: a guide, review or
 * "best of" page is editorial; a shop, product or category page is a marketplace/retailer.
 */
export function typeFromPage(url: string, title: string, html = ""): { type: SourceType; confidence: number } | undefined {
  let path = "";
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {}
  const ogType = (meta(html, "og:type") ?? "").toLowerCase();
  const t = title.toLowerCase();
  if (ogType === "product" || /"@type"\s*:\s*"Product"/.test(html)) return { type: "Marketplace", confidence: 0.85 };
  if (/\/(blog|learn|guides?|expert-advice|reviews?|articles?|stories|magazine|news|advice)\b/.test(path) || ogType === "article") return { type: "Editorial / Publisher", confidence: 0.8 };
  if (/\b(\d+ best|best|top \d+|review|reviewed|tested|buying guide|guide|vs\.?|how to)\b/.test(t)) return { type: "Editorial / Publisher", confidence: 0.75 };
  if (/\/(shop|products?|p|collections?|category|c|s|f|cart|dp)\b/.test(path) || /\b(free shipping|shop|buy|sale|delivery|add to cart)\b/.test(t)) return { type: "Marketplace", confidence: 0.75 };
  return undefined;
}
