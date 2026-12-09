/** All server settings in one place, read from the environment. */
import path from "path";

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  /** "live" uses real collectors where keys exist; "demo" uses DemoSource everywhere. */
  mode: process.env.PROMPT_RADAR_MODE === "live" ? ("live" as const) : ("demo" as const),
  dataDir: process.env.PROMPT_RADAR_DATA_DIR ?? path.join(process.cwd(), ".data"),
  workers: num(process.env.PROMPT_RADAR_WORKERS, 16),
  /**
   * Free-tier guard. Each live provider gets a request budget per day or month; when it is
   * used up, jobs wait for the next period instead of running into paid usage.
   * Set these to your own plan's free limits (check the provider's pricing page).
   */
  quotas: {
    gemini: { limit: num(process.env.GEMINI_DAILY_LIMIT, 200), period: "day" as const },
    groq: { limit: num(process.env.GROQ_DAILY_LIMIT, 100), period: "day" as const },
    serpapi: { limit: num(process.env.SERPAPI_MONTHLY_LIMIT, 100), period: "month" as const },
  },
  /** Times Gemini is asked each prompt (answers vary; more repeats = steadier numbers, more quota). */
  geminiRepeats: Math.max(1, Math.min(5, num(process.env.GEMINI_REPEATS, 3))),
  /** Postgres connection string. When set, data lives in Postgres; otherwise in JSON files under dataDir. */
  databaseUrl: process.env.DATABASE_URL,
  dbPoolSize: num(process.env.PROMPT_RADAR_DB_POOL, process.env.VERCEL ? 3 : 10),
  /** How often the scheduler looks for projects whose next check is due. */
  schedulerIntervalMs: num(process.env.PROMPT_RADAR_SCHEDULER_MS, 60_000),
  /** Shared team login. Both must be set to require a login; leave unset for local use. */
  auth: {
    password: process.env.PROMPT_RADAR_PASSWORD,
    secret: process.env.PROMPT_RADAR_SESSION_SECRET,
  },
  llm: {
    /**
     * Claude (paid, no free tier) for prompt writing, answer analysis, unknown-domain
     * classification and summary findings. Off unless PROMPT_RADAR_LLM=on is set on purpose:
     * an API key lying around never turns on paid usage. Every step has a free rule-based path.
     */
    enabled: process.env.PROMPT_RADAR_LLM === "on",
    model: process.env.PROMPT_RADAR_LLM_MODEL ?? "claude-opus-5-5",
  },
};
