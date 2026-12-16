/**
 * Collectors fetch one AI answer for one (prompt, platform, repeat).
 *
 * Demo mode (default): deterministic DemoSource with simulated latency.
 * Live mode: set PROMPT_RADAR_MODE=live plus the keys below. A platform without a key
 * falls back to demo so a run never stalls.
 *   GEMINI_API_KEY   -> Gemini with Google Search grounding
 *   SERPAPI_API_KEY  -> Google AI Overview and Google AI Mode
 * Every live request first reserves one unit of that provider's free quota (server/quota):
 * when the free budget is used up the job waits for the next day or month, never paid usage.
 * The live adapters follow the public API docs but have not been run against real keys
 * in this prototype: test them with one run before relying on them.
 */
import { responseFromAnswer } from "@/domain/capture/response-builder";
import { generateResponse } from "@/domain/demo/demo-source";
import { PLATFORM_INFO } from "@/domain/platforms";
import type { Platform, Prompt, Response, Run } from "@/domain/types";
import { config } from "@/server/config";
import { ProviderRejected, QuotaExhausted, release, reserve, type QuotaKey } from "@/server/quota";

/** The provider refused: refund the reserved unit, then fail (at once if retrying cannot help). */
async function refused(key: QuotaKey, provider: string, res: globalThis.Response): Promise<never> {
  await release(key).catch(() => {});
  let detail = "";
  try {
    const body = await res.text();
    detail = (JSON.parse(body)?.error?.message ?? body).slice(0, 200);
  } catch {}
  throw new ProviderRejected(provider, res.status, detail);
}

export interface Collector {
  /** Max parallel requests for this platform across all users. */
  concurrency: number;
  /** Max requests per minute across all users (provider limit). */
  perMinute: number;
  collect(run: Run, prompt: Prompt, platform: Platform, rep: number): Promise<Response>;
}

/** Reserve one free request or stop the job until the quota resets. */
async function spend(key: QuotaKey) {
  const r = await reserve(key);
  if (!r.ok) throw new QuotaExhausted(key, r.retryAt);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const live = config.mode === "live";

const GL: Record<string, string> = { "India-EN": "in", "US-EN": "us", "UK-EN": "uk", "UAE-EN": "ae" };

/**
 * Neutral response-format instructions rotated across runs and repeats so live LLMs
 * do not fall into a single repetitive answer structure after 3-4 runs/projects.
 */
const ANSWER_STYLES = [
  "Answer in natural, flowing paragraphs without numbered lists or bullet points.",
  "Structure the answer as concise bullet points grouped by use-case or buyer need.",
  "Format the answer as a short comparison of options highlighting key pros and trade-offs.",
  "Start with a direct 2-sentence takeaway, then give brief labeled notes on the main options or factors.",
  "Answer in a conversational advisor tone, explaining what fits different budgets or preferences.",
  "Use a compact comparison table or structured summary followed by a brief closing note.",
];

function styleFor(run: Run, prompt: Prompt, platform: Platform, rep: number): string {
  const key = `${run.id}|${prompt.id}|${platform}|${rep}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const style = ANSWER_STYLES[(h >>> 0) % ANSWER_STYLES.length];
  return `Answer the user's question objectively without favoring or inventing brands. Use fresh, natural phrasing and vary your opening and explanation angle instead of generic boilerplate. ${style}`;
}

const demo: Collector = {
  concurrency: 8,
  perMinute: 600,
  async collect(run, prompt, platform, rep) {
    await sleep(150 + Math.random() * 450);
    return generateResponse(run, prompt, platform, rep);
  },
};

const gemini: Collector = {
  concurrency: 4,
  perMinute: Number(process.env.GEMINI_RPM ?? 10),
  async collect(run, prompt, platform, rep) {
    await spend("gemini");
    const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
    // Search grounding gives cited sources but has its own quota, which some free keys lack.
    // Grounding (Google Search) is billed separately: only when explicitly turned on.
    const grounded = process.env.GEMINI_GROUNDING === "on";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: styleFor(run, prompt, platform, rep) }] },
        contents: [{ parts: [{ text: prompt.text }] }],
        generationConfig: { temperature: Number(process.env.GEMINI_TEMPERATURE ?? 0.9) },
        ...(grounded ? { tools: [{ google_search: {} }] } : {}),
      }),
    });
    if (!res.ok) await refused("gemini", "Gemini", res);
    const j = await res.json();
    const cand = j.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    // Grounding chunks give a redirect URI plus the source domain as title.
    const urls = (cand?.groundingMetadata?.groundingChunks ?? [])
      .map((c: { web?: { uri?: string; title?: string } }) => c.web)
      .filter(Boolean)
      .map((w: { uri?: string; title?: string }) => ({ url: w.title && !/^https?:/.test(w.title) ? w.title : w.uri ?? "", title: w.title }));
    return responseFromAnswer(run, prompt, platform, rep, text, urls, "api");
  },
};

/** OpenAI's open-weight model on Groq's free tier (OpenAI-compatible API). Web search only when GROQ_SEARCH=on. */
const gptOss: Collector = {
  concurrency: 2,
  // Long answers hit Groq's free tokens-per-minute limit well before its request limit.
  perMinute: Number(process.env.GROQ_RPM ?? 3),
  async collect(run, prompt, platform, rep) {
    await spend("groq");
    const searched = process.env.GROQ_SEARCH === "on";
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL ?? "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: styleFor(run, prompt, platform, rep) },
          { role: "user", content: prompt.text },
        ],
        temperature: Number(process.env.GROQ_TEMPERATURE ?? 0.9),
        max_completion_tokens: 1500,
        ...(searched ? { tools: [{ type: "browser_search" }], tool_choice: "required" } : {}),
      }),
    });
    if (!res.ok) await refused("groq", "Groq", res);
    const j = await res.json();
    const msg = j.choices?.[0]?.message ?? {};
    const text = String(msg.content ?? "");
    // Sources: the pages the search tool opened, plus any links written in the answer.
    const urls: { url: string; title?: string }[] = [];
    for (const t of msg.executed_tools ?? []) for (const r of t?.search_results?.results ?? []) if (r?.url) urls.push({ url: r.url, title: r.title });
    if (searched) for (const m of text.matchAll(/https?:\/\/[^\s)\]>"'】]+/g)) urls.push({ url: m[0].replace(/[.,;]+$/, "") });
    return responseFromAnswer(run, prompt, platform, rep, text, urls, "api");
  },
};

function serp(engine: "google" | "google_ai_mode" | "bing_copilot"): Collector {
  return {
    concurrency: 3,
    perMinute: Number(process.env.SERPAPI_RPM ?? 30),
    async collect(run, prompt, platform, rep) {
      await spend("serpapi");
      // Bing Copilot takes only the query; the Google engines take country and language.
      // no_cache=true avoids returning cached SERPs when re-running live tests.
      const q = new URLSearchParams(
        engine === "bing_copilot"
          ? { engine, q: prompt.text, no_cache: "true", api_key: process.env.SERPAPI_API_KEY! }
          : { engine, q: prompt.text, gl: GL[run.setup.market] ?? "in", hl: "en", no_cache: "true", api_key: process.env.SERPAPI_API_KEY! },
      );
      const res = await fetch(`https://serpapi.com/search.json?${q}`);
      if (!res.ok) await refused("serpapi", "SerpApi", res);
      let j = await res.json();
      let block = engine === "google" ? j.ai_overview : j;
      // AI Overview sometimes needs a second request with its page token.
      // The follow-up costs another search: only when free quota is left, otherwise keep what we have.
      if (block?.page_token && (await reserve("serpapi")).ok) {
        const q2 = new URLSearchParams({ engine: "google_ai_overview", page_token: block.page_token, no_cache: "true", api_key: process.env.SERPAPI_API_KEY! });
        const r2 = await fetch(`https://serpapi.com/search.json?${q2}`);
        if (r2.ok) {
          j = await r2.json();
          block = j.ai_overview;
        }
      }
      if (!block || !(block.text_blocks || block.references)) {
        return { id: `${prompt.id}-${platform}-${rep}`, promptId: prompt.id, platform, repeatNo: rep, answer: "No AI Overview shown for this query.", brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: false, capture: "api", citations: [] };
      }
      const text = [typeof block.header === "string" ? block.header : "", serpText(block.text_blocks ?? [])].filter(Boolean).join("\n");
      const urls = (block.references ?? []).map((r: { link: string; title?: string }) => ({ url: r.link, title: r.title }));
      return responseFromAnswer(run, prompt, platform, rep, text, urls, "api");
    },
  };
}

/** SerpApi UI phrases and markers that are not part of the answer. */
const SERP_NOISE = [/\[Highlight (start|end)\]/gi, /Go to product viewer dialog for this item\.?/gi, /Opens in new tab\.?/gi];

/**
 * All answer text from SerpApi text blocks, in reading order. Blocks nest: a list item has a
 * title and a snippet and may hold its own list; tables come as rows. Missing these loses
 * every brand named inside a list ("Here are the most trusted brands:" then nothing).
 */
export function serpText(blocks: unknown[]): string {
  const lines: string[] = [];
  const walk = (b: unknown, depth: number) => {
    if (!b || typeof b !== "object" || depth > 6) return;
    const o = b as Record<string, unknown>;
    const head = [o.title, o.snippet].filter((x): x is string => typeof x === "string" && !!x.trim());
    if (head.length) lines.push((depth > 0 && o.type !== "heading" ? "- " : "") + head.join(": "));
    for (const key of ["list", "text_blocks", "items"]) if (Array.isArray(o[key])) (o[key] as unknown[]).forEach((x) => walk(x, depth + 1));
    if (Array.isArray(o.table)) for (const row of o.table as unknown[]) if (Array.isArray(row)) lines.push(row.map(String).join(" | "));
  };
  blocks.forEach((b) => walk(b, 0));
  let out = lines.join("\n");
  for (const re of SERP_NOISE) out = out.replace(re, "");
  return out.replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:])/g, "$1").trim();
}

const LIVE: Partial<Record<Platform, () => Collector | null>> = {
  Gemini: () => (process.env.GEMINI_API_KEY ? gemini : null),
  "Google AI Overview": () => (process.env.SERPAPI_API_KEY ? serp("google") : null),
  "Google AI Mode": () => (process.env.SERPAPI_API_KEY ? serp("google_ai_mode") : null),
  "OpenAI gpt-oss": () => (process.env.GROQ_API_KEY ? gptOss : null),
  "Bing Copilot": () => (process.env.SERPAPI_API_KEY ? serp("bing_copilot") : null),
};

/** True when a live platform can be collected on this server (live mode and its key set). */
export const liveAvailable = (platform: Platform) => live && !!LIVE[platform]?.();

/** A live run must never get demo answers mixed in: a platform with no key fails, plainly. */
const unavailable: Collector = {
  concurrency: 1,
  perMinute: 600,
  async collect(_run, _prompt, platform) {
    throw new ProviderRejected(platform, 404, `not connected: add ${PLATFORM_INFO[platform].keyEnv ?? "its key"} to .env.local, or paste these answers in`);
  },
};

const cache = new Map<string, Collector>();
export function collectorFor(platform: Platform, isDemoRun: boolean): { key: string; collector: Collector } {
  const real = !isDemoRun && live ? LIVE[platform]?.() : null;
  const key = real ? `live:${platform}` : !isDemoRun && live ? "unavailable" : "demo";
  if (!cache.has(key)) cache.set(key, real ?? (key === "unavailable" ? unavailable : demo));
  return { key, collector: cache.get(key)! };
}
