/**
 * Modular web discovery adapter:
 *  - Primary: Tavily API free tier (1,000 credits/month, no credit card required)
 *  - Optional fallback: Brave Search API ($5/month free credit, requires card)
 * Both are gated by server/quota so free budgets are never exceeded.
 */
import { reserve, release } from "@/server/quota";

export interface DiscoveryResult {
  title: string;
  url: string;
  snippet: string;
  score?: number;
  provider: "tavily" | "brave";
}

export interface DiscoveryResponse {
  ok: boolean;
  provider?: "tavily" | "brave";
  results: DiscoveryResult[];
  error?: string;
}

async function searchTavily(query: string, maxResults: number): Promise<DiscoveryResponse> {
  const r = await reserve("tavily", 1);
  if (!r.ok) return { ok: false, results: [], error: `Tavily quota exhausted until ${r.retryAt.toISOString()}` };
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query,
        search_depth: "basic", // 1 credit per request
        max_results: Math.min(10, maxResults),
        include_answer: false,
      }),
    });
    if (!res.ok) {
      await release("tavily", 1).catch(() => {});
      return { ok: false, results: [], error: `Tavily HTTP ${res.status}` };
    }
    const j = (await res.json()) as { results?: { title?: string; url?: string; content?: string; score?: number }[] };
    const results: DiscoveryResult[] = (j.results ?? [])
      .filter((x) => x.url)
      .map((x) => ({
        title: x.title ?? x.url!,
        url: x.url!,
        snippet: x.content ?? "",
        score: x.score,
        provider: "tavily",
      }));
    return { ok: true, provider: "tavily", results };
  } catch (e) {
    await release("tavily", 1).catch(() => {});
    return { ok: false, results: [], error: e instanceof Error ? e.message : String(e) };
  }
}

async function searchBrave(query: string, maxResults: number): Promise<DiscoveryResponse> {
  const r = await reserve("brave", 1);
  if (!r.ok) return { ok: false, results: [], error: `Brave quota exhausted until ${r.retryAt.toISOString()}` };
  try {
    const q = new URLSearchParams({ q: query, count: String(Math.min(10, maxResults)) });
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${q}`, {
      signal: AbortSignal.timeout(20_000),
      headers: { accept: "application/json", "x-subscription-token": process.env.BRAVE_SEARCH_API_KEY! },
    });
    if (!res.ok) {
      await release("brave", 1).catch(() => {});
      return { ok: false, results: [], error: `Brave HTTP ${res.status}` };
    }
    const j = (await res.json()) as { web?: { results?: { title?: string; url?: string; description?: string }[] } };
    const results: DiscoveryResult[] = (j.web?.results ?? [])
      .filter((x) => x.url)
      .map((x) => ({
        title: x.title ?? x.url!,
        url: x.url!,
        snippet: x.description ?? "",
        provider: "brave",
      }));
    return { ok: true, provider: "brave", results };
  } catch (e) {
    await release("brave", 1).catch(() => {});
    return { ok: false, results: [], error: e instanceof Error ? e.message : String(e) };
  }
}

export async function discoverWeb(query: string, maxResults = 5): Promise<DiscoveryResponse> {
  if (process.env.TAVILY_API_KEY) {
    const t = await searchTavily(query, maxResults);
    if (t.ok) return t;
    if (!process.env.BRAVE_SEARCH_API_KEY) return t;
  }
  if (process.env.BRAVE_SEARCH_API_KEY) {
    return searchBrave(query, maxResults);
  }
  return { ok: false, results: [], error: "No discovery API key configured (TAVILY_API_KEY or BRAVE_SEARCH_API_KEY)" };
}

