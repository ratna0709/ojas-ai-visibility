import { classifyDomain, domainOf, pageTypeFor, parseCitations } from "@/domain/classification/classify";
import { analyzeAnswer } from "@/domain/analysis/answer-analysis";
import type { Citation, Platform, Prompt, Response, Run } from "@/domain/types";

/**
 * Turn a pasted ChatGPT / Perplexity answer into a Response: links become classified
 * citations, brand names and aliases in the text become mentions (in order of appearance).
 */
export function responseFromPaste(run: Run, prompt: Prompt, platform: Platform, pasted: string): Response {
  return responseFromAnswer(run, prompt, platform, 1, pasted, parseCitations(pasted), "manual");
}

/** Shared by manual capture and live collectors: answer text + cited URLs -> Response. */
export function responseFromAnswer(
  run: Run,
  prompt: Prompt,
  platform: Platform,
  repeatNo: number,
  text: string,
  urls: { url: string; title?: string }[] | string[],
  capture: "api" | "manual",
): Response {
  const brands = run.setup.brands;
  const answerText = text.replace(/https?:\/\/\S+/g, " ");
  const brandInsights = analyzeAnswer(answerText, brands);
  const mentioned = brandInsights.map((x) => x.brand);
  const client = brands.find((b) => b.role === "client");
  const clientIdx = client ? mentioned.indexOf(client.name) : -1;

  const list = (urls as (string | { url: string; title?: string })[]).map((u) => (typeof u === "string" ? { url: u, title: undefined } : u));
  const citations: Citation[] = list.map(({ url, title }, i) => {
    const domain = /^https?:/.test(url) ? domainOf(url) : url;
    const cls = classifyDomain(domain, brands);
    const brand = brands.find((b) => domain === b.domain || domain.endsWith("." + b.domain));
    return {
      position: i + 1,
      url,
      domain,
      title: title ?? url,
      sourceType: cls.sourceType,
      pageType: pageTypeFor(cls.sourceType, title ?? url),
      method: cls.method,
      confidence: cls.confidence,
      // Page contents are not fetched for manual captures yet.
      featuresClient: brand ? brand.role === "client" : null,
      featuresCompetitors: brand && brand.role === "competitor" ? [brand.name] : [],
    };
  });

  return {
    id: `${prompt.id}-${platform}-${repeatNo}`,
    promptId: prompt.id,
    platform,
    repeatNo,
    answer: text.trim(),
    brandsMentioned: mentioned,
    clientMentioned: clientIdx >= 0,
    clientPosition: clientIdx >= 0 ? clientIdx + 1 : null,
    aioPresent: true,
    capture,
    citations,
    brandInsights,
  };
}
