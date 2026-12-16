/**
 * Optional self-hosted Crawl4AI sidecar client (Playwright + BeautifulSoup/Trafilatura).
 * Configured via CRAWL4AI_URL and optional CRAWL4AI_API_TOKEN.
 */
import { config } from "@/server/config";

export interface Crawl4AiResponse {
  success: boolean;
  url: string;
  html?: string;
  markdown?: string;
  cleanedText?: string;
  title?: string;
  links?: string[];
  error?: string;
}

export const crawl4aiConfigured = () => !!config.crawler.crawl4aiUrl;

export async function fetchViaCrawl4Ai(url: string): Promise<Crawl4AiResponse | null> {
  const base = config.crawler.crawl4aiUrl;
  if (!base) return null;

  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (config.crawler.crawl4aiToken) headers["authorization"] = `Bearer ${config.crawler.crawl4aiToken}`;

    const res = await fetch(`${base}/crawl`, {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers,
      body: JSON.stringify({
        urls: [url],
        word_count_threshold: 10,
        bypass_cache: false,
      }),
    });
    if (!res.ok) {
      return { success: false, url, error: `Crawl4AI HTTP ${res.status}` };
    }
    const j = (await res.json()) as {
      results?: {
        url?: string;
        success?: boolean;
        html?: string;
        cleaned_html?: string;
        markdown?: string | { raw_markdown?: string };
        metadata?: { title?: string };
        links?: { internal?: { href?: string }[] };
        error_message?: string;
      }[];
    };
    const r = j.results?.[0];
    if (!r || r.success === false) {
      return { success: false, url, error: r?.error_message ?? "Crawl4AI returned no result" };
    }
    const md = typeof r.markdown === "string" ? r.markdown : r.markdown?.raw_markdown ?? "";
    const links = (r.links?.internal ?? []).map((l) => l.href).filter((h): h is string => !!h);
    return {
      success: true,
      url: r.url ?? url,
      html: r.html ?? r.cleaned_html,
      markdown: md,
      title: r.metadata?.title,
      links,
    };
  } catch (e) {
    return { success: false, url, error: e instanceof Error ? e.message : String(e) };
  }
}

