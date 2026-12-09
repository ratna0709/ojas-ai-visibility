/**
 * Store on local JSON files: one file per run and one per project. For development and
 * single-server use; production uses pg-store.
 *
 * Reads come from memory. Writes are serialised per run and written behind (at most one
 * file rewrite per FLUSH_MS per run), so a run with hundreds of answers does not rewrite
 * its file hundreds of times. If the server stops between flushes, the queue re-collects
 * the few answers that were not yet on disk.
 */
import { promises as fs } from "fs";
import path from "path";
import type { Project } from "@/domain/projects/types";
import type { Review } from "@/domain/review/types";
import type { Response, Run } from "@/domain/types";
import { config } from "@/server/config";
import { NotFound, type Insights, type Store } from "./store";

interface RunRecord {
  run: Run;
  responses: Record<string, Response>;
  failures: Record<string, string>;
  insights?: Insights;
  /** `${responseId}|${reviewer}` -> review */
  reviews?: Record<string, Review>;
}

const RUNS = path.join(config.dataDir, "runs");
const PROJECTS = path.join(config.dataDir, "projects");
const USAGE = path.join(config.dataDir, "usage.json");
const FLUSH_MS = 400;

// One shared load, so concurrent first calls cannot each read the file and lose a count.
let usageWrite: Promise<void> = Promise.resolve();
let usageLoad: Promise<Record<string, number>> | null = null;
function loadUsage() {
  return (usageLoad ??= (async () => {
    await fs.mkdir(config.dataDir, { recursive: true });
    try {
      return JSON.parse(await fs.readFile(USAGE, "utf8")) as Record<string, number>;
    } catch {
      return {};
    }
  })());
}

type State = {
  runs: Map<string, RunRecord>;
  projects: Map<string, Project>;
  locks: Map<string, Promise<unknown>>;
  flush: Map<string, { timer: ReturnType<typeof setTimeout> | null; writing: Promise<void> }>;
  loading?: Promise<void>;
};
const g = globalThis as { __prFileStore?: State };
const S: State = (g.__prFileStore ??= { runs: new Map(), projects: new Map(), locks: new Map(), flush: new Map() });

const safe = (id: string) => /^[a-z0-9-]+$/i.test(id);

async function readDir<T>(dir: string, each: (v: T) => void) {
  await fs.mkdir(dir, { recursive: true });
  for (const f of await fs.readdir(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      each(JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as T);
    } catch {
      /* skip unreadable or half-written file */
    }
  }
}

function load() {
  return (S.loading ??= (async () => {
    await readDir<RunRecord>(RUNS, (rec) => S.runs.set(rec.run.id, { ...rec, failures: rec.failures ?? {}, responses: rec.responses ?? {} }));
    await readDir<Project>(PROJECTS, (p) => S.projects.set(p.id, p));
  })());
}

async function writeAtomic(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

function scheduleWrite(id: string) {
  const f = S.flush.get(id) ?? { timer: null, writing: Promise.resolve() };
  S.flush.set(id, f);
  if (f.timer) return;
  f.timer = setTimeout(() => {
    f.timer = null;
    f.writing = f.writing
      .then(() => {
        const rec = S.runs.get(id);
        return rec ? writeAtomic(path.join(RUNS, `${id}.json`), rec) : undefined;
      })
      .catch(() => {});
  }, FLUSH_MS);
}

async function flushNow(id: string) {
  const f = S.flush.get(id);
  if (!f) return;
  if (f.timer) clearTimeout(f.timer);
  f.timer = null;
  await f.writing;
  S.flush.delete(id);
}

/** Serialise changes to one run; different runs never wait on each other. */
async function locked<T>(id: string, fn: (rec: RunRecord) => T): Promise<T> {
  await load();
  const prev = S.locks.get(id) ?? Promise.resolve();
  const next = prev.then(() => {
    const rec = S.runs.get(id);
    if (!rec) throw new NotFound(`Run ${id}`);
    const out = fn(rec);
    scheduleWrite(id);
    return out;
  });
  S.locks.set(id, next.catch(() => {}));
  return next;
}

const leases = new Map<string, { owner: string; until: number }>();

export const fileStore: Store = {
  kind: "file",

  async listRuns(filter) {
    await load();
    return [...S.runs.values()]
      .map((r) => r.run)
      .filter((r) => (!filter?.projectId || r.projectId === filter.projectId) && (!filter?.status || r.status === filter.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async getRun(id) {
    await load();
    return S.runs.get(id)?.run;
  },
  async insertRun(run) {
    await load();
    if (!safe(run.id)) throw new Error("bad id");
    S.runs.set(run.id, { run, responses: {}, failures: {} });
    await writeAtomic(path.join(RUNS, `${run.id}.json`), S.runs.get(run.id));
    return run;
  },
  updateRun: (id, change) =>
    locked(id, (rec) => {
      change(rec.run);
      return rec.run;
    }),
  async deleteRun(id) {
    await load();
    if (!safe(id)) return;
    S.runs.delete(id);
    await flushNow(id); // an in-flight write must not recreate the file
    await fs.rm(path.join(RUNS, `${id}.json`), { force: true });
  },

  putResponses: (runId, responses) =>
    locked(runId, (rec) => {
      for (const r of responses) {
        rec.responses[r.id] = r;
        delete rec.failures[r.id];
      }
      rec.insights = undefined;
    }),
  async listResponses(runId) {
    await load();
    return Object.values(S.runs.get(runId)?.responses ?? {});
  },
  async responseIds(runId) {
    await load();
    return new Set(Object.keys(S.runs.get(runId)?.responses ?? {}));
  },

  setFailure: (runId, key, error) =>
    locked(runId, (rec) => {
      rec.failures[key] = error.slice(0, 300);
    }),
  clearFailures: (runId) =>
    locked(runId, (rec) => {
      rec.failures = {};
    }),
  async listFailures(runId) {
    await load();
    return { ...(S.runs.get(runId)?.failures ?? {}) };
  },

  async getInsights(runId) {
    await load();
    return S.runs.get(runId)?.insights;
  },
  setInsights: (runId, insights) =>
    locked(runId, (rec) => {
      rec.insights = insights;
    }),

  putReview: (runId, review) =>
    locked(runId, (rec) => {
      (rec.reviews ??= {})[`${review.responseId}|${review.reviewer}`] = review;
    }),
  async listReviews(runId) {
    await load();
    return Object.values(S.runs.get(runId)?.reviews ?? {});
  },

  async listProjects() {
    await load();
    return [...S.projects.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async getProject(id) {
    await load();
    return S.projects.get(id);
  },
  async saveProject(p) {
    await load();
    if (!safe(p.id)) throw new Error("bad id");
    S.projects.set(p.id, p);
    await fs.mkdir(PROJECTS, { recursive: true });
    await writeAtomic(path.join(PROJECTS, `${p.id}.json`), p);
    return p;
  },
  async deleteProject(id) {
    await load();
    if (!safe(id)) return;
    S.projects.delete(id);
    await fs.rm(path.join(PROJECTS, `${id}.json`), { force: true });
  },
  async claimCheck(id, due, next) {
    await load();
    const p = S.projects.get(id);
    if (!p || p.nextCheckAt !== due) return false; // single process: this check-and-set cannot interleave
    const updated = { ...p, nextCheckAt: next };
    S.projects.set(id, updated);
    await writeAtomic(path.join(PROJECTS, `${id}.json`), updated);
    return true;
  },
  async useQuota(key, period, n, limit) {
    const usage = await loadUsage();
    const k = `${key}|${period}`;
    const used = (usage[k] ?? 0) + n;
    if (used > limit) return null; // check and add with no await in between: cannot interleave
    usage[k] = used;
    // Writes go one after another: two renames of the same temp file must not overlap.
    usageWrite = usageWrite.then(() => writeAtomic(USAGE, usage)).catch(() => {});
    await usageWrite;
    return used;
  },
  async quotaUsed(key, period) {
    return (await loadUsage())[`${key}|${period}`] ?? 0;
  },
  // One process owns the files, so leases only need to live in memory.
  async claimLease(name, owner, ttlMs) {
    const l = leases.get(name);
    if (l && l.owner !== owner && l.until > Date.now()) return false;
    leases.set(name, { owner, until: Date.now() + ttlMs });
    return true;
  },
  async releaseLease(name, owner) {
    if (leases.get(name)?.owner === owner) leases.delete(name);
  },
};
