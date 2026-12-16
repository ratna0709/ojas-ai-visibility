/**
 * Every AI platform the tool tracks, in one place: how answers are collected, which free
 * quota a live request uses, and whether the answer comes from a web search (like the real
 * app) or from the model alone. Read by the server, the forms and the run page.
 */
import { MANUAL_PLATFORMS, type Platform } from "./types";

/** Free allowances a live platform draws on (server/config.ts holds the limits). */
export type Provider = "gemini" | "serpapi" | "groq";

export interface PlatformInfo {
  /** "live": collected automatically when its key is set; "manual": answers are pasted in. */
  how: "live" | "manual";
  provider?: Provider;
  /** Free requests one prompt uses on that provider (AI Overview may need a follow-up search). */
  cost?: number;
  /** Environment variable holding the key. */
  keyEnv?: string;
  /** How a live answer is fetched, shown on the run page. */
  via?: string;
  /** True when the answer is built from a live web search, as in the real app. */
  web: boolean;
  /** Where to ask a manual platform. */
  openUrl?: string;
  /** One line for the forms. */
  note: string;
  /** No longer offered for new runs (kept so old runs still show). */
  retired?: boolean;
}

export const PLATFORM_INFO: Record<Platform, PlatformInfo> = {
  Gemini: { how: "live", provider: "gemini", cost: 1, keyEnv: "GEMINI_API_KEY", via: "Gemini API", web: false, note: "Google Gemini API. Web search is off on the free key, so the answer comes from the model." },
  "Google AI Overview": { how: "live", provider: "serpapi", cost: 2, keyEnv: "SERPAPI_API_KEY", via: "SerpApi · AI Overview", web: true, note: "The AI box on Google results. Up to 2 searches a prompt." },
  "Google AI Mode": { how: "live", provider: "serpapi", cost: 1, retired: true, keyEnv: "SERPAPI_API_KEY", via: "SerpApi · AI Mode", web: true, note: "Google's AI Mode tab, with cited sources." },
  "Bing Copilot": { how: "live", provider: "serpapi", cost: 1, retired: true, keyEnv: "SERPAPI_API_KEY", via: "SerpApi · Bing Copilot", web: true, note: "Microsoft Copilot answers, with cited sources." },
  "OpenAI gpt-oss": { how: "live", provider: "groq", cost: 1, keyEnv: "GROQ_API_KEY", via: "Groq · gpt-oss", web: false, note: "OpenAI's free open model, run on Groq. Not the ChatGPT app: no web search, no cited sources." },
  ChatGPT: { how: "manual", web: true, openUrl: "https://chatgpt.com/?temporary-chat=true&q=", note: "Opens a fresh Temporary Chat on chatgpt.com (no history/memory). Paste answers back." },
  Perplexity: { how: "manual", web: true, openUrl: "https://www.perplexity.ai/search?q=", note: "Paste answers from perplexity.ai." },
  Claude: { how: "manual", web: true, openUrl: "https://claude.ai/", note: "Paste answers from claude.ai.", retired: true },
  Grok: { how: "manual", web: true, openUrl: "https://grok.com/", note: "Paste answers from grok.com or X.", retired: true },
  DeepSeek: { how: "manual", web: true, openUrl: "https://chat.deepseek.com/", note: "Paste answers from chat.deepseek.com.", retired: true },
};

// The two lists must agree.
for (const p of MANUAL_PLATFORMS) if (PLATFORM_INFO[p].how !== "manual") throw new Error(`${p} is listed as manual`);

export const LIVE_PLATFORMS = (Object.keys(PLATFORM_INFO) as Platform[]).filter((p) => PLATFORM_INFO[p].how === "live");

/** Platforms offered for new runs and projects. */
export const OFFERED_PLATFORMS = (Object.keys(PLATFORM_INFO) as Platform[]).filter((p) => !PLATFORM_INFO[p].retired);

/** One click: open the platform with the prompt already typed in (ChatGPT and Perplexity read ?q=). */
export function askUrl(platform: Platform, text: string) {
  const u = PLATFORM_INFO[platform].openUrl;
  if (!u) return null;
  return u.endsWith("q=") ? u + encodeURIComponent(text) : u;
}
