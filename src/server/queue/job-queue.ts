/**
 * Shared collection queue.
 *
 * Why: before, collection ran inside one browser tab, one job at a time. Now every
 * (prompt x platform x repeat) is a job on the server, and several users' runs are
 * processed at the same time:
 *
 *  - Fair share: runs are served round-robin, one job each in turn. A 150-job run that
 *    started first does not make a later run wait until it finishes.
 *  - Per-platform limits: each collector has its own concurrency and requests-per-minute
 *    budget, shared by all users, so we stay inside provider limits. A slow platform does
 *    not hold up the others.
 *  - Retries with backoff (3 attempts), then the job is marked failed and can be retried.
 *  - Idempotent: a job whose answer is already stored is skipped. Runs still "collecting"
 *    when the server restarts are re-queued on the first request.
 *
 * The queue lives in one Node process. On a server that stays up (`next start`) it runs by
 * itself. On serverless hosting (Vercel) the process is frozen between requests, so the queue
 * is paused and only runs while a request holds the worker lease and drives it (see worker.ts).
 */
import { repeatsFor } from "@/domain/demo/demo-source";
import { MANUAL_PLATFORMS, type Platform, type Run } from "@/domain/types";
import { collectorFor, type Collector } from "@/server/collectors";
import { config } from "@/server/config";
import { ProviderRejected, QuotaExhausted } from "@/server/quota";
import { storeResponse } from "@/server/services/responses";
import { store } from "@/server/storage";

interface Job {
  key: string; // responseId: `${promptId}-${platform}-${rep}`
  runId: string;
  promptId: string;
  platform: Platform;
  rep: number;
  attempts: number;
  rateWaits?: number;
  notBefore: number;
  /** Set while the job waits for a provider's free quota to reset. */
  quotaWait?: { key: string; until: number };
}

interface Lane {
  active: number;
  /** request start times in the last minute */
  starts: number[];
}

const MAX_ATTEMPTS = 3;
const GLOBAL_CONCURRENCY = config.workers;

interface QueueState {
  perRun: Map<string, Job[]>;
  /** Snapshot of each queued run (prompts are frozen once collection starts): no storage read per job. */
  runs: Map<string, Run>;
  /** Listeners by name, so a dev-server reload replaces a listener instead of adding a copy. */
  drained: Map<string, (runId: string) => unknown>;
  order: string[]; // round-robin order of run ids
  cursor: number;
  running: Set<string>;
  lanes: Map<string, Lane>;
  timer: NodeJS.Timeout | null;
  resumed: boolean;
  /** True on serverless hosts until a request drives the queue. */
  paused: boolean;
  stats: { done: number; failed: number; startedAt: number };
}
const g = globalThis as { __prQueue?: QueueState };
const Q: QueueState = (g.__prQueue ??= {
  perRun: new Map(),
  runs: new Map(),
  drained: new Map(),
  order: [],
  cursor: 0,
  running: new Set(),
  lanes: new Map(),
  timer: null,
  resumed: false,
  paused: !!process.env.VERCEL,
  stats: { done: 0, failed: 0, startedAt: Date.now() },
});

function lane(key: string): Lane {
  let l = Q.lanes.get(key);
  if (!l) Q.lanes.set(key, (l = { active: 0, starts: [] }));
  return l;
}

function laneFree(l: Lane, c: Collector, now: number) {
  l.starts = l.starts.filter((t) => now - t < 60_000);
  return l.active < c.concurrency && l.starts.length < c.perMinute;
}

/** Add every missing automatic job for a run. Safe to call more than once. */
export async function enqueueRun(runId: string) {
  const run = await store.getRun(runId);
  if (!run) return 0;
  const stored = await store.responseIds(runId);
  const existing = new Set((Q.perRun.get(runId) ?? []).map((j) => j.key));
  const jobs: Job[] = [];
  for (const prompt of run.prompts)
    for (const platform of run.setup.platforms) {
      if (MANUAL_PLATFORMS.includes(platform)) continue;
      for (let rep = 1; rep <= repeatsFor(platform, run); rep++) {
        const key = `${prompt.id}-${platform}-${rep}`;
        if (stored.has(key) || existing.has(key) || Q.running.has(`${runId}|${key}`)) continue;
        jobs.push({ key, runId, promptId: prompt.id, platform, rep, attempts: 0, notBefore: 0 });
      }
    }
  if (jobs.length) {
    Q.runs.set(runId, run);
    Q.perRun.set(runId, [...(Q.perRun.get(runId) ?? []), ...jobs]);
    if (!Q.order.includes(runId)) Q.order.push(runId);
  }
  kick();
  return jobs.length;
}

/** Drop queued jobs for a run (on delete). Jobs already running finish and are ignored. */
export function cancelRun(runId: string) {
  Q.perRun.delete(runId);
  Q.runs.delete(runId);
  Q.order = Q.order.filter((id) => id !== runId);
}

export async function resumeOnce() {
  if (Q.resumed) return;
  Q.resumed = true;
  for (const run of await store.listRuns({ status: "collecting" })) await enqueueRun(run.id);
}

function kick() {
  if (Q.timer) return;
  Q.timer = setTimeout(tick, 0);
}

/** Pick the next job round-robin over runs, skipping jobs whose platform lane is busy. */
function tick() {
  Q.timer = null;
  if (Q.paused) return;
  const now = Date.now();
  let started = 0;
  let wait = Infinity;
  let idleRounds = 0;

  while (Q.running.size < GLOBAL_CONCURRENCY && Q.order.length && idleRounds < Q.order.length) {
    Q.cursor %= Q.order.length;
    const runId = Q.order[Q.cursor];
    const jobs = Q.perRun.get(runId) ?? [];
    if (!jobs.length) {
      Q.perRun.delete(runId);
      Q.order.splice(Q.cursor, 1);
      continue;
    }
    const run = Q.runs.get(runId);
    if (!run) {
      cancelRun(runId);
      continue;
    }
    const idx = jobs.findIndex((j) => {
      if (j.notBefore > now) return (wait = Math.min(wait, j.notBefore - now)), false;
      const { key, collector } = collectorFor(j.platform, run.isDemo);
      return laneFree(lane(key), collector, now);
    });
    Q.cursor++;
    if (idx === -1) {
      idleRounds++;
      continue;
    }
    idleRounds = 0;
    const [job] = jobs.splice(idx, 1);
    start(job, run);
    started++;
  }
  // Something is still queued but blocked by limits or backoff: check again soon.
  if (Q.order.length && !Q.timer) Q.timer = setTimeout(tick, Number.isFinite(wait) ? Math.min(wait, 1000) : started ? 50 : 250);
}

function start(job: Job, run: Run) {
  const { key: laneKey, collector } = collectorFor(job.platform, run.isDemo);
  const l = lane(laneKey);
  l.active++;
  l.starts.push(Date.now());
  const runningKey = `${job.runId}|${job.key}`;
  Q.running.add(runningKey);
  const prompt = run.prompts.find((p) => p.id === job.promptId)!;

  collector
    .collect(run, prompt, job.platform, job.rep)
    .then((response) => storeResponse(job.runId, response))
    .then(() => Q.stats.done++)
    .catch(async (err: unknown) => {
      if (err instanceof QuotaExhausted) {
        // Not a failure: wait for the free quota to reset, without using up a retry.
        job.notBefore = err.retryAt.getTime();
        job.quotaWait = { key: err.key, until: job.notBefore };
        if (await store.getRun(job.runId)) {
          Q.perRun.set(job.runId, [...(Q.perRun.get(job.runId) ?? []), job]);
          if (!Q.order.includes(job.runId)) Q.order.push(job.runId);
        }
        return;
      }
      // Asked too fast (429) or provider busy (503): wait a full minute, then retry, up to 5 times.
      const tooFast = err instanceof ProviderRejected && (err.status === 429 || err.status === 503) && (job.rateWaits ?? 0) < 5;
      if (tooFast) job.rateWaits = (job.rateWaits ?? 0) + 1;
      else job.attempts++;
      // Bad key, unknown model or bad request: retrying cannot help.
      if (err instanceof ProviderRejected && err.permanent) job.attempts = MAX_ATTEMPTS;
      const stillExists = await store.getRun(job.runId);
      if (job.attempts < MAX_ATTEMPTS && stillExists) {
        job.notBefore = Date.now() + (tooFast ? 65_000 : 1000 * 2 ** job.attempts);
        Q.perRun.set(job.runId, [...(Q.perRun.get(job.runId) ?? []), job]);
        if (!Q.order.includes(job.runId)) Q.order.push(job.runId);
      } else if (stillExists) {
        Q.stats.failed++;
        await store.setFailure(job.runId, job.key, String((err as Error)?.message ?? err)).catch(() => {});
      }
    })
    .finally(() => {
      l.active--;
      Q.running.delete(runningKey);
      if (!pendingFor(job.runId)) {
        Q.runs.delete(job.runId);
        for (const fn of Q.drained.values()) Promise.resolve(fn(job.runId)).catch(() => {});
      }
      kick();
    });
}

export function pendingFor(runId: string) {
  return (Q.perRun.get(runId)?.length ?? 0) + [...Q.running].filter((k) => k.startsWith(runId + "|")).length;
}

/** Start or stop handing out jobs. Running jobs always finish. */
export function setPaused(paused: boolean) {
  Q.paused = paused;
  if (!paused) kick();
}

/** True while a job is running or one could start before `before` (jobs waiting for tomorrow's quota do not count). */
export const queueBusy = (before: number) => Q.running.size > 0 || [...Q.perRun.values()].some((jobs) => jobs.some((j) => j.notBefore < before));
export const runningJobs = () => Q.running.size;

/** Called once a run has no queued or running jobs left (all answered or failed). */
export function onRunDrained(name: string, fn: (runId: string) => unknown) {
  Q.drained.set(name, fn);
}

/** Retry failed jobs for a run. */
export async function retryFailed(runId: string) {
  await store.clearFailures(runId);
  return enqueueRun(runId);
}

export function queueStats(forRunId?: string) {
  let queued = 0;
  let mine = 0;
  for (const [id, jobs] of Q.perRun) {
    queued += jobs.length;
    if (id === forRunId) mine = jobs.length;
  }
  const running = [...Q.running];
  const waits = (Q.perRun.get(forRunId ?? "") ?? []).filter((j) => j.quotaWait && j.quotaWait.until > Date.now());
  return {
    /** Jobs of this run waiting for a free quota to reset, and the earliest reset. */
    waitingForQuota: waits.length,
    quotaResumesAt: waits.length ? new Date(Math.min(...waits.map((j) => j.quotaWait!.until))).toISOString() : null,
    activeRuns: Q.order.length,
    queued,
    queuedOtherRuns: queued - mine,
    running: running.length,
    runningForRun: forRunId ? running.filter((k) => k.startsWith(forRunId + "|")).length : 0,
    workers: GLOBAL_CONCURRENCY,
    lanes: Object.fromEntries([...Q.lanes].map(([k, l]) => [k, { active: l.active, lastMinute: l.starts.length }])),
    ...Q.stats,
  };
}
