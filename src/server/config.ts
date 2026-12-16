/** All server settings in one place, read from the environment. */
import path from "path";

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

/**
 * Free-plan ceilings:
 * - Gemini: dynamic per-project limits (checked in AI Studio); 450/day kept as conservative guardrail.
 * - Groq: free plan guardrail.
 * - SerpApi: free 250/month.
 * - Tavily: free Researcher plan 1,000 credits/month (950 ceiling).
 * - Brave: $5/mo credit (~1,000 queries/month, requires card; 900 ceiling when enabled).
 */
const FREE_CEILING = { gemini: 450, groq: 500, serpapi: 250, tavily: 950, brave: 900 };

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
    // Hard ceilings below each free plan: a typo in an env var can never push usage past them.
    gemini: { limit: Math.min(num(process.env.GEMINI_DAILY_LIMIT, 200), FREE_CEILING.gemini), period: "day" as const },
    groq: { limit: Math.min(num(process.env.GROQ_DAILY_LIMIT, 100), FREE_CEILING.groq), period: "day" as const },
    serpapi: { limit: Math.min(num(process.env.SERPAPI_MONTHLY_LIMIT, 100), FREE_CEILING.serpapi), period: "month" as const },
    tavily: { limit: Math.min(num(process.env.TAVILY_MONTHLY_LIMIT, 800), FREE_CEILING.tavily), period: "month" as const },
    brave: { limit: Math.min(num(process.env.BRAVE_MONTHLY_LIMIT, 900), FREE_CEILING.brave), period: "month" as const },
  },
  crawler: {
    crawl4aiUrl: process.env.CRAWL4AI_URL?.replace(/\/+$/, ""),
    crawl4aiToken: process.env.CRAWL4AI_API_TOKEN,
    sharedPublicCache: process.env.CRAWL_SHARED_PUBLIC_CACHE !== "off",
    maxSitePages: Math.max(1, Math.min(100, num(process.env.CRAWL_MAX_SITE_PAGES, 25))),
    maxConcurrency: Math.max(1, Math.min(8, num(process.env.CRAWL_MAX_CONCURRENCY, 4))),
    rateLimitMs: Math.max(100, num(process.env.CRAWL_RATE_LIMIT_MS, 500)),
  },
  workerTickSecret: process.env.WORKER_TICK_SECRET ?? process.env.CRON_SECRET,
  qstashToken: process.env.QSTASH_TOKEN,
  /** Times Gemini is asked each prompt (answers vary; more repeats = steadier numbers, more quota). */
  geminiRepeats: Math.max(1, Math.min(5, num(process.env.GEMINI_REPEATS, 1))),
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
    // Locked off: this build uses free sources only. Every step has a free rule-based path.
    enabled: false as boolean,
    model: process.env.PROMPT_RADAR_LLM_MODEL ?? "claude-opus-5-5",
  },
};
