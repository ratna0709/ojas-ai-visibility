import type { Brand, ClassMethod, PageType, SourceType } from "@/domain/types";

/** Shared Domain Dictionary (pre-filled). One owner, every change recorded. */
export const DOMAIN_DICTIONARY: Record<string, SourceType> = {
  "amazon.in": "Marketplace",
  "myntra.com": "Marketplace",
  "flipkart.com": "Marketplace",
  "ajio.com": "Marketplace",
  "nykaafashion.com": "Marketplace",
  "meesho.com": "Marketplace",
  "vogue.in": "Editorial / Publisher",
  "femina.in": "Editorial / Publisher",
  "elle.in": "Editorial / Publisher",
  "grazia.co.in": "Editorial / Publisher",
  "cosmopolitan.in": "Editorial / Publisher",
  "wedmegood.com": "Editorial / Publisher",
  "quora.com": "UGC / Forum",
  "wikipedia.org": "Reference",
  "britannica.com": "Reference",
  "pinterest.com": "Social",
  "instagram.com": "Social",
  "x.com": "Social",
  "thehindu.com": "News / PR",
  "economictimes.indiatimes.com": "News / PR",
  "livemint.com": "News / PR",
  "handlooms.nic.in": "Institutional",
  // Global
  "rei.com": "Marketplace",
  "zappos.com": "Marketplace",
  "dickssportinggoods.com": "Marketplace",
  "dsw.com": "Marketplace",
  "backcountry.com": "Marketplace",
  "walmart.com": "Marketplace",
  "target.com": "Marketplace",
  "ebay.com": "Marketplace",
  "etsy.com": "Marketplace",
  "runrepeat.com": "Editorial / Publisher",
  "outdoorgearlab.com": "Editorial / Publisher",
  "outsideonline.com": "Editorial / Publisher",
  "backpacker.com": "Editorial / Publisher",
  "runnersworld.com": "Editorial / Publisher",
  "nytimes.com": "Editorial / Publisher",
  "wired.com": "Editorial / Publisher",
  "theverge.com": "Editorial / Publisher",
  "cnet.com": "Editorial / Publisher",
  "techradar.com": "Editorial / Publisher",
  "forbes.com": "Editorial / Publisher",
  "gq.com": "Editorial / Publisher",
  "facebook.com": "Social",
  "tiktok.com": "Social",
  "linkedin.com": "Social",
  "twitter.com": "Social",
  "trustpilot.com": "UGC / Forum",
  "stackexchange.com": "UGC / Forum",
  "bbc.com": "News / PR",
  "reuters.com": "News / PR",
  "prnewswire.com": "News / PR",
  "businesswire.com": "News / PR",
};

const URL_RULES: { re: RegExp; type: SourceType }[] = [
  { re: /(^|\.)reddit\.com$/, type: "UGC / Forum" },
  { re: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/, type: "Video" },
  { re: /(^|\.)(amazon|flipkart|myntra|ajio|meesho)\./, type: "Marketplace" },
  { re: /wikipedia\.org$/, type: "Reference" },
  { re: /\.(gov|nic)\.in$|\.gov$|\.edu$|\.ac\.[a-z]{2}$/, type: "Institutional" },
];

export interface ClassResult {
  sourceType: SourceType;
  method: ClassMethod;
  confidence: number;
}

/** Four tiers, cheapest first. The LLM tier is simulated in the prototype. */
export function classifyDomain(domain: string, brands: Brand[], llmGuess?: { type: SourceType; confidence: number }): ClassResult {
  const brand = brands.find((b) => domain === b.domain || domain.endsWith("." + b.domain));
  if (brand) return { sourceType: brand.role === "client" ? "Client site" : "Competitor site", method: "brand", confidence: 1 };
  // Also match subdomains of dictionary sites (us.amazon.com, m.facebook.com).
  const dict = DOMAIN_DICTIONARY[domain] ?? Object.entries(DOMAIN_DICTIONARY).find(([d]) => domain.endsWith("." + d))?.[1];
  if (dict) return { sourceType: dict, method: "dictionary", confidence: 1 };
  const rule = URL_RULES.find((r) => r.re.test(domain));
  if (rule) return { sourceType: rule.type, method: "rule", confidence: 0.98 };
  if (llmGuess) return { sourceType: llmGuess.type, method: "llm", confidence: llmGuess.confidence };
  return { sourceType: "Other", method: "llm", confidence: 0.5 };
}

export function pageTypeFor(sourceType: SourceType, title: string): PageType {
  if (/\b(best|top \d+|\d+ best|top)\b/i.test(title)) return "Listicle";
  switch (sourceType) {
    case "UGC / Forum":
      return "Forum thread";
    case "Video":
      return "Video";
    case "Marketplace":
      return /buy|price/i.test(title) ? "Product page" : "Category page";
    case "News / PR":
      return "News article";
    case "Client site":
    case "Competitor site":
      return /collection|shop/i.test(title) ? "Category page" : "Blog or guide";
    default:
      return "Blog or guide";
  }
}

export const REVIEW_THRESHOLD = 0.8;

/** Parse pasted AI answers: markdown links, bare URLs, numbered source lists. */
export function parseCitations(text: string): string[] {
  const urls = new Set<string>();
  const md = /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g;
  const bare = /https?:\/\/[^\s)\]>"']+/g;
  for (const m of text.matchAll(md)) urls.add(clean(m[1]));
  for (const m of text.matchAll(bare)) urls.add(clean(m[0]));
  return [...urls];
}

/** Trailing punctuation and tracking tags (utm_*, e.g. ?utm_source=chatgpt.com) are removed. */
function clean(u: string) {
  const url = u.replace(/[.,;:]+$/, "");
  try {
    const x = new URL(url);
    for (const k of [...x.searchParams.keys()]) if (/^utm_/i.test(k)) x.searchParams.delete(k);
    return x.toString().replace(/\?$/, "");
  } catch {
    return url;
  }
}

export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
