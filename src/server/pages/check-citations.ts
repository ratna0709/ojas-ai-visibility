/** Applies the page checker to an answer's citations: real address, title, type, brands on the page. */
import { pageFeatures } from "@/domain/analysis/page-features";
import { brandsOnPage, typeFromPage } from "@/domain/analysis/page-brands";
import { classifyDomain, domainOf, pageTypeFor } from "@/domain/classification/classify";
import type { Brand, Citation, Response } from "@/domain/types";
import { checkPage } from "./page-checker";

export const pageCheckOn = () => process.env.PROMPT_RADAR_PAGE_CHECK !== "off";

async function checkCitation(c: Citation, brands: Brand[]): Promise<Citation> {
  const start = c.citedAs ?? c.url;
  if (!/^https?:\/\//i.test(start)) return c;
  const page = await checkPage(start);
  if (!page) {
    // Could not open it: still name the website type from what we know.
    let cls = classifyDomain(c.domain, brands);
    const guess = cls.sourceType === "Other" ? typeFromPage(c.url, c.title) : undefined;
    if (guess) cls = { sourceType: guess.type, method: "page", confidence: guess.confidence };
    return { ...c, sourceType: cls.sourceType, pageType: pageTypeFor(cls.sourceType, c.title), method: cls.method, confidence: cls.confidence, checked: false };
  }
  const moved = domainOf(page.url) !== domainOf(start);
  const url = moved ? page.url : c.url;
  const domain = domainOf(url);
  const title = page.title || (c.title && c.title !== c.url ? c.title : url);
  let cls = classifyDomain(domain, brands);
  if (cls.sourceType === "Other") {
    const guess = typeFromPage(url, title, page.html);
    if (guess) cls = { sourceType: guess.type, method: "page", confidence: guess.confidence };
  }
  const own = brands.find((b) => domain === b.domain || domain.endsWith("." + b.domain));
  const on = page.readable ? brandsOnPage(`${title} ${page.text}`, brands) : null;
  return {
    ...c,
    url,
    domain,
    title,
    citedAs: moved ? start : c.citedAs,
    sourceType: cls.sourceType,
    pageType: pageTypeFor(cls.sourceType, title),
    method: cls.method,
    confidence: cls.confidence,
    checked: page.readable,
    features: page.readable ? pageFeatures({ html: page.html, text: page.text, title }, brands) : undefined,
    featuresClient: on ? on.featuresClient || own?.role === "client" : own ? own.role === "client" : null,
    featuresCompetitors: on ? [...new Set([...on.competitors, ...(own?.role === "competitor" ? [own.name] : [])])] : own?.role === "competitor" ? [own.name] : [],
  };
}

export async function checkCitations(r: Response, brands: Brand[]): Promise<Response> {
  if (!r.citations.length) return r;
  return { ...r, citations: await Promise.all(r.citations.map((c) => checkCitation(c, brands).catch(() => c))) };
}
