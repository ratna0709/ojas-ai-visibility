# Prompt Radar (prototype)

Shows which sources AI platforms cite for each type of customer question, where the client is missing, and what to do first.

**Status:** working on demo data. Prompt generation, answer analysis, classification and scoring run on the real logic; AI answers and citations come from `DemoSource` (`src/domain/demo/demo-source.ts`) until live collectors are switched on.

Two ways to work:
- **Projects** (main): a client's brands, up to 100 prompts grouped by topic, and a schedule (daily / weekly / manual). Each check asks the same questions in fresh wording and adds a point to the trends.
- **One-off runs**: a single 25-prompt research from 5 keywords, with a prompt review step.

## Run locally

```bash
npm install
npm install -D tsx                       # test runner
npm install @anthropic-ai/sdk zod        # optional: Claude features
npm run dev
npm test                                 # unit + store + scheduler tests
```

Open http://localhost:3000. The "Sarees: India-EN" demo run (client Garden Vareli) is pre-loaded; "New research" creates your own run.

Data is stored on the server: in Postgres when `DATABASE_URL` is set (schema in `src/server/storage/schema.ts`, applied automatically), otherwise in JSON files under `.data/`. Everyone using the same server sees the same projects, and collection keeps going if a tab is closed. Run `npm run build && npm start` on a long-running server (VM or container); the scheduler and the queue live in that process.

### Environment (all optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PROMPT_RADAR_MODE` | demo | `live` turns on the real collectors below |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_RPM` | - , gemini-3.5-flash-lite, 10 | Gemini |
| `GEMINI_GROUNDING` | on | `off` when the free key has no Search grounding quota |
| `SERPAPI_API_KEY`, `SERPAPI_RPM` | - , 30 | Google AI Overview, AI Mode and Bing Copilot |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_DAILY_LIMIT` | - , openai/gpt-oss-120b, 100 | OpenAI's free open model on Groq (no web search) |
| `PROMPT_RADAR_PAGE_CHECK` | on | `off` stops opening cited pages |
| `CRON_SECRET` | - | Vercel only: protects the daily job |
| `PROMPT_RADAR_WORKERS` | 16 | Max jobs running at once across all users |
| `DATABASE_URL` | - | Postgres connection string; unset = JSON files |
| `PROMPT_RADAR_DB_POOL` | 10 | Postgres connections per server |
| `PROMPT_RADAR_DATA_DIR` | .data | JSON files (`runs/`, `projects/`) and the shared domain cache |
| `PROMPT_RADAR_SCHEDULER_MS` | 60000 | How often the scheduler looks for due checks |
| `PROMPT_RADAR_PASSWORD`, `PROMPT_RADAR_SESSION_SECRET` | - | Both set = team login required on every page and API (7-day signed cookie) |
| `GEMINI_DAILY_LIMIT` | 200 | Free Gemini requests per day (UTC). Set to your free tier's limit |
| `SERPAPI_MONTHLY_LIMIT` | 100 | Free SerpApi searches per month. Set to your free plan's limit |
| `GEMINI_REPEATS` | 3 | Times Gemini is asked each prompt (1-5); fewer = less quota, noisier numbers |
| `PROMPT_RADAR_LLM` | off | `on` enables Claude (paid, no free tier). An API key alone never turns it on |
| `PROMPT_RADAR_LLM_MODEL` | claude-opus-5-5 | Claude model |

**Free tiers only.** Every live request first reserves one unit of that provider's free quota; when it is used up, jobs wait for the next day or month instead of running into paid usage (`src/server/quota.ts`). The project form shows how many requests a project uses against the limits. ChatGPT and Perplexity use free manual capture. Claude features are off unless explicitly enabled; every step has a free rule-based path.

Gemini, Google AI Overview and Google AI Mode have been run with real free keys. Bing Copilot and the Groq model have not yet.

## Deploy on Vercel (free Hobby plan)

Vercel runs the app as functions that stop between requests, so the tool works differently there than on a server that stays up:

- **Data goes in Postgres.** Files are not kept on Vercel, so the app refuses to start there without `DATABASE_URL`.
- **Collection runs while someone is watching.** The run page asks for progress every few seconds, and each of those requests works the queue for up to about 4 minutes (`src/server/queue/worker.ts`). A lease in the database makes sure only one request works it at a time. If nobody has the page open, collection pauses and carries on next time.
- **Scheduled checks start once a day.** The Hobby plan allows one cron run a day (`vercel.json`, 02:30 UTC); it starts due checks and works the queue for about 4 minutes. A weekly project with a large check may need someone to open its run page to finish.
- **A login is required.** On Vercel the app shows only a notice until `PROMPT_RADAR_PASSWORD` and `PROMPT_RADAR_SESSION_SECRET` are set, so nobody can use up the free quotas.

Steps:

1. Put the project in a private GitHub repository (GitHub Desktop: File > Add local repository, then Publish, keep "private" ticked). `.env.local` and `.data/` are ignored and never uploaded.
2. At vercel.com, sign up free with GitHub, choose **Add New > Project**, and import the repository. Keep the default settings.
3. In the project, open **Storage > Create Database > Neon (Postgres)**, free plan, and connect it to the project. This sets `DATABASE_URL`.
4. In **Settings > Environment Variables**, add the same values as in `.env.local` (`PROMPT_RADAR_MODE`, the API keys and limits), plus:
   - `PROMPT_RADAR_PASSWORD`: the team password
   - `PROMPT_RADAR_SESSION_SECRET`: any random text of 32 characters or more
   - `CRON_SECRET`: any random text of 16 characters or more
5. **Deployments > Redeploy**, so the new settings are used. Open the address Vercel gives and sign in.

Projects and checks made on this computer stay here; the deployed tool starts empty apart from the demo run.

## Architecture

Layers depend downward only: `app` -> `server/services` -> (`domain`, `server/*` infrastructure). `domain` has no I/O and runs in the browser, on the server and in tests.

```
src/
  app/                      Next.js UI pages + thin API routes (HTTP only, no business logic)
    api/_http.ts            shared error mapping for every route
  components/               UI building blocks
  client/                   browser state (store.tsx) and Excel export
  domain/                   pure logic, no I/O
    types.ts
    prompts/engine.ts       templates v1 / v2 bank, seeded picker, intent rules
    prompts/prompt-set.ts   project prompt sets: topic slots (max 100) + fresh wording per check
    prompts/validate.ts     checks every AI-written prompt must pass
    projects/               project and schedule types
    analysis/               per-brand rank, recommendation, sentiment and evidence for each answer
    classification/         brand -> dictionary -> URL rule tiers
    capture/                answer text + links -> Response
    analytics/              citation share, gaps, opportunities, brand metrics with 95% ranges, summary facts
    demo/                   deterministic demo answers
    __tests__/              unit tests (npm test)
  server/
    config.ts               every environment setting
    services/               use cases: projects and checks, runs, collection, findings, storing answers
    storage/                Store interface; file-store (JSON) and pg-store (Postgres); demo overlay
    queue/                  fair shared job queue with per-platform limits and retries
    scheduler.ts            starts due checks; each is claimed atomically so it starts once
    auth/                   team login session (signed cookie), enforced by src/middleware.ts
    collectors/             demo, Gemini, SerpApi adapters
    llm/                    Claude: client, prompt writer, answer analyst, domain classifier, findings writer
```

## Where Claude is used (and how it is kept honest)

| Step | Claude does | Checked in code | Fallback |
| --- | --- | --- | --- |
| Prompts (template v3) | Rewrites each v2 slot (intent, keyword, style) in natural wording | keyword present, no brand names, 4-40 words, no near-duplicates; intent drift is flagged for the reviewer | bank wording for that slot |
| Citation classification | Classifies domains the dictionary and URL rules do not know, in one batched call | output limited to the source-type list; results cached and shared by all runs | "Other" |
| Answer analysis | Judges whether each named brand is recommended, and its sentiment | must quote the answer verbatim, and the quote must name the brand; rank always comes from text order | rule-based analysis |
| Summary findings | Writes 4-6 findings from computed facts only (never raw answers) | every number must appear in the facts, or the finding is dropped | rule-based findings |

All calls use structured outputs (Zod schema), so the response is parsed JSON, not free text. Turn on with `PROMPT_RADAR_LLM=on` (credentials from `ant auth login` or `ANTHROPIC_API_KEY`); default model `claude-opus-5-5` (`PROMPT_RADAR_LLM_MODEL`).

## Next

- Live collectors: ChatGPT and Perplexity APIs, test Gemini and SerpApi with real keys.
- Queue on Postgres (`SELECT ... FOR UPDATE SKIP LOCKED`) so several servers share collection; storage and scheduler are already multi-server safe.
- Hand-graded answer set to measure the analysis accuracy.
