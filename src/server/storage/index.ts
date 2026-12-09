/**
 * The store the app uses: Postgres when DATABASE_URL is set, JSON files otherwise.
 * The built-in demo run is served from memory on top of either, read-only, so it never
 * touches the database.
 */
import { DEMO_BRANDS, DEMO_KEYWORDS, generateResponses } from "@/domain/demo/demo-source";
import { DEFAULT_ATTRIBUTES, generatePrompts } from "@/domain/prompts/engine";
import type { Plan } from "@/domain/plan/types";
import { PLATFORMS, type Response, type Run } from "@/domain/types";
import { config } from "@/server/config";
import { fileStore } from "./file-store";
import { pgStore } from "./pg-store";
import { NotFound, type Insights, type Store } from "./store";

export { NotFound } from "./store";
export type { Insights, Store } from "./store";

export const DEMO_ID = "demo-saree";

type Demo = { run: Run; responses: Response[]; insights?: Insights };
const g = globalThis as { __prDemo?: Demo };

function buildDemo(): Demo {
  const run: Run = {
    id: DEMO_ID,
    createdAt: "2026-12-03T10:00:00.000Z",
    setup: { name: "Sarees: India-EN", keywords: DEMO_KEYWORDS, attributes: DEFAULT_ATTRIBUTES, market: "India-EN", platforms: [...PLATFORMS], brands: DEMO_BRANDS },
    prompts: generatePrompts(DEMO_KEYWORDS, DEFAULT_ATTRIBUTES),
    status: "complete",
    isDemo: true,
    templateVersion: "v1",
  };
  return { run, responses: generateResponses(run) };
}
const demo = () => (g.__prDemo ??= buildDemo());
export function resetDemo() {
  g.__prDemo = buildDemo();
}

/** The demo run is read-only except for its plan, which is kept in memory until the server restarts. */
export function setDemoPlan(plan: Plan) {
  const d = demo();
  d.run = { ...d.run, plan };
  return d.run;
}

// Serverless hosts have no disk that lasts: without a database every answer would be lost.
if (process.env.VERCEL && !config.databaseUrl) throw new Error("On Vercel, Prompt Radar needs a Postgres database: add one (Storage > Neon) so DATABASE_URL is set, then redeploy.");

const base: Store = config.databaseUrl ? pgStore : fileStore;
const isDemo = (id: string) => id === DEMO_ID;
const readOnly = () => {
  throw new Error("The demo run is read-only");
};

export const store: Store = {
  ...base,
  kind: base.kind,
  async listRuns(filter) {
    const runs = await base.listRuns(filter);
    const showDemo = !filter?.projectId && (!filter?.status || filter.status === demo().run.status);
    return showDemo ? [demo().run, ...runs] : runs;
  },
  getRun: (id) => (isDemo(id) ? Promise.resolve(demo().run) : base.getRun(id)),
  updateRun: (id, change) => (isDemo(id) ? Promise.resolve(readOnly()) : base.updateRun(id, change)),
  deleteRun: (id) => (isDemo(id) ? Promise.resolve() : base.deleteRun(id)),
  putResponses: (id, rs) => (isDemo(id) ? Promise.resolve(readOnly()) : base.putResponses(id, rs)),
  listResponses: (id) => (isDemo(id) ? Promise.resolve(demo().responses) : base.listResponses(id)),
  responseIds: (id) => (isDemo(id) ? Promise.resolve(new Set(demo().responses.map((r) => r.id))) : base.responseIds(id)),
  setFailure: (id, k, e) => (isDemo(id) ? Promise.resolve() : base.setFailure(id, k, e)),
  clearFailures: (id) => (isDemo(id) ? Promise.resolve() : base.clearFailures(id)),
  listFailures: (id) => (isDemo(id) ? Promise.resolve({}) : base.listFailures(id)),
  putReview: (id, rv) => (isDemo(id) ? Promise.resolve() : base.putReview(id, rv)),
  listReviews: (id) => (isDemo(id) ? Promise.resolve([]) : base.listReviews(id)),
  getInsights: (id) => (isDemo(id) ? Promise.resolve(demo().insights) : base.getInsights(id)),
  setInsights: (id, ins) => (isDemo(id) ? Promise.resolve(void (demo().insights = ins)) : base.setInsights(id, ins)),
};

/** Run, or NotFound. */
export async function requireRun(id: string) {
  const run = await store.getRun(id);
  if (!run) throw new NotFound(`Run ${id}`);
  return run;
}
