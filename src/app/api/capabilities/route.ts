import { PLATFORM_INFO } from "@/domain/platforms";
import { PLATFORMS } from "@/domain/types";
import { liveAvailable } from "@/server/collectors";
import { config } from "@/server/config";
import { quotaStatus } from "@/server/quota";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

/** What this server can do, so the UI can show or hide options, and how much free quota is left. */
export const GET = () =>
  handle(async () => ({
    mode: config.mode,
    llm: config.llm.enabled,
    model: config.llm.enabled ? config.llm.model : null,
    live: {
      gemini: config.mode === "live" && !!process.env.GEMINI_API_KEY,
      groq: config.mode === "live" && !!process.env.GROQ_API_KEY,
      serpapi: config.mode === "live" && !!process.env.SERPAPI_API_KEY,
    },
    /** Per platform: live and connected, live but missing its key, or pasted in by hand. */
    platforms: Object.fromEntries(
      PLATFORMS.map((p) => [p, { how: PLATFORM_INFO[p].how, available: PLATFORM_INFO[p].how === "manual" || config.mode !== "live" || liveAvailable(p), web: PLATFORM_INFO[p].web, note: PLATFORM_INFO[p].note, keyEnv: PLATFORM_INFO[p].keyEnv ?? null }]),
    ),
    geminiRepeats: config.geminiRepeats,
    quotas: await quotaStatus(),
  }));
