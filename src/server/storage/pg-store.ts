/**
 * Store on Postgres (DATABASE_URL). Each operation is one or two SQL statements; answers
 * live in their own table, so saving one answer never rewrites the others.
 *
 * The `pg` driver is loaded only when DATABASE_URL is set, so the app runs on file storage
 * without it. It is listed in package.json, so hosts that install packages (Vercel) have it.
 */
import type { Review } from "@/domain/review/types";
import type { Project } from "@/domain/projects/types";
import type { Response, Run } from "@/domain/types";
import { config } from "@/server/config";
import { SCHEMA } from "./schema";
import { NotFound, type Insights, type Store } from "./store";

// Minimal shape of the parts of `pg` used here.
interface Client {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number | null }>;
  release(): void;
}
interface Pool {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number | null }>;
  connect(): Promise<Client>;
}


async function connect() {
  // A literal module name, so hosts that bundle functions (Vercel) ship the driver.
  const pg = (await import("pg")) as { default?: { Pool: new (o: object) => Pool }; Pool?: new (o: object) => Pool };
  const PoolCtor = pg.Pool ?? pg.default!.Pool;
  const pool = new PoolCtor({ connectionString: config.databaseUrl, max: config.dbPoolSize });
  await pool.query(SCHEMA);
  return pool;
}

const g2 = globalThis as { __prPgPool?: Promise<Pool> };
function db(): Promise<Pool> {
  // A failed connection is not kept, so the next request tries again.
  return (g2.__prPgPool ??= connect().catch((e) => {
    g2.__prPgPool = undefined;
    throw e;
  }));
}

async function q<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await (await db()).query<R>(sql, params)).rows;
}

async function tx<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const pool = await db();
  const c = await pool.connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export const pgStore: Store = {
  kind: "postgres",

  async listRuns(filter) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter?.projectId) where.push(`project_id = $${params.push(filter.projectId)}`);
    if (filter?.status) where.push(`status = $${params.push(filter.status)}`);
    const rows = await q<{ data: Run }>(`select data from runs ${where.length ? "where " + where.join(" and ") : ""} order by created_at`, params);
    return rows.map((r) => r.data);
  },
  async getRun(id) {
    return (await q<{ data: Run }>("select data from runs where id = $1", [id]))[0]?.data;
  },
  async insertRun(run) {
    await q("insert into runs (id, project_id, created_at, status, data) values ($1, $2, $3, $4, $5)", [run.id, run.projectId ?? null, run.createdAt, run.status, run]);
    return run;
  },
  updateRun: (id, change) =>
    tx(async (c) => {
      const run = (await c.query<{ data: Run }>("select data from runs where id = $1 for update", [id])).rows[0]?.data;
      if (!run) throw new NotFound(`Run ${id}`);
      change(run);
      await c.query("update runs set data = $2, status = $3 where id = $1", [id, run, run.status]);
      return run;
    }),
  async deleteRun(id) {
    await q("delete from runs where id = $1", [id]);
  },

  putResponses: (runId, responses) =>
    tx(async (c) => {
      if (!responses.length) return;
      const values: string[] = [];
      const params: unknown[] = [runId];
      for (const r of responses) values.push(`($1, $${params.push(r.id)}, $${params.push(r)})`);
      await c.query(`insert into responses (run_id, id, data) values ${values.join(", ")} on conflict (run_id, id) do update set data = excluded.data`, params);
      await c.query("delete from failures where run_id = $1 and job_key = any($2)", [runId, responses.map((r) => r.id)]);
      await c.query("update runs set insights = null where id = $1", [runId]);
    }),
  async listResponses(runId) {
    return (await q<{ data: Response }>("select data from responses where run_id = $1", [runId])).map((r) => r.data);
  },
  async responseIds(runId) {
    return new Set((await q<{ id: string }>("select id from responses where run_id = $1", [runId])).map((r) => r.id));
  },

  async setFailure(runId, key, error) {
    await q("insert into failures (run_id, job_key, error) values ($1, $2, $3) on conflict (run_id, job_key) do update set error = excluded.error", [runId, key, error.slice(0, 300)]);
  },
  async clearFailures(runId) {
    await q("delete from failures where run_id = $1", [runId]);
  },
  async listFailures(runId) {
    return Object.fromEntries((await q<{ job_key: string; error: string }>("select job_key, error from failures where run_id = $1", [runId])).map((r) => [r.job_key, r.error]));
  },

  async putReview(runId, review) {
    await q("insert into reviews (run_id, response_id, reviewer, data) values ($1, $2, $3, $4) on conflict (run_id, response_id, reviewer) do update set data = excluded.data", [runId, review.responseId, review.reviewer, review]);
  },
  async listReviews(runId) {
    return (await q<{ data: Review }>("select data from reviews where run_id = $1", [runId])).map((r) => r.data);
  },

  async getInsights(runId) {
    return (await q<{ insights: Insights | null }>("select insights from runs where id = $1", [runId]))[0]?.insights ?? undefined;
  },
  async setInsights(runId, insights) {
    await q("update runs set insights = $2 where id = $1", [runId, insights]);
  },

  async listProjects() {
    return (await q<{ data: Project }>("select data from projects order by created_at")).map((r) => r.data);
  },
  async getProject(id) {
    return (await q<{ data: Project }>("select data from projects where id = $1", [id]))[0]?.data;
  },
  async saveProject(p) {
    await q("insert into projects (id, created_at, data) values ($1, $2, $3) on conflict (id) do update set data = excluded.data", [p.id, p.createdAt, p]);
    return p;
  },
  async deleteProject(id) {
    await q("delete from projects where id = $1", [id]);
  },
  async claimCheck(id, due, next) {
    // Compare-and-set in one statement: only one server's update matches the old value.
    const rows = await q(
      `update projects set data = case when $3::text is null then data - 'nextCheckAt' else jsonb_set(data, '{nextCheckAt}', to_jsonb($3::text)) end
       where id = $1 and data->>'nextCheckAt' = $2 returning id`,
      [id, due, next ?? null],
    );
    return rows.length === 1;
  },
  async useQuota(key, period, n, limit) {
    // One statement: insert or add, but only while the total stays within the limit.
    const rows = await q<{ used: number }>(
      // Explicit casts: each parameter is used twice, and Postgres must not guess its type.
      `insert into usage (key, period, used) select $1::text, $2::text, $3::int where $3::int <= $4::int
       on conflict (key, period) do update set used = usage.used + excluded.used
       where usage.used + excluded.used <= $4::int
       returning used`,
      [key, period, n, limit],
    );
    return rows[0]?.used ?? null;
  },
  async quotaUsed(key, period) {
    return (await q<{ used: number }>("select used from usage where key = $1 and period = $2", [key, period]))[0]?.used ?? 0;
  },
  async claimLease(name, owner, ttlMs) {
    // One statement: taken only when free, expired or already ours.
    const rows = await q(
      `insert into leases (name, owner, until) values ($1, $2, now() + $3 * interval '1 millisecond')
       on conflict (name) do update set owner = excluded.owner, until = excluded.until
       where leases.owner = excluded.owner or leases.until < now()
       returning name`,
      [name, owner, ttlMs],
    );
    return rows.length === 1;
  },
  async releaseLease(name, owner) {
    await q("delete from leases where name = $1 and owner = $2", [name, owner]);
  },
};
