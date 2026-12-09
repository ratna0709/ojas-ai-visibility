/**
 * Working the queue on serverless hosting (Vercel).
 *
 * There the process is frozen as soon as a request ends, so the queue cannot run by itself.
 * Instead a request "drives" it: it takes the worker lease (one holder at a time, kept in the
 * database), re-queues every run that is still collecting, and stays alive while jobs run.
 * The run page polls for progress every few seconds, and each poll offers to drive, so
 * collection continues for as long as someone has the page open; the daily cron drives it
 * for scheduled checks. If an instance dies mid-way the lease expires and the next request
 * takes over; jobs whose answers are stored are never asked again.
 *
 * On a server that stays up none of this is used: the queue runs by itself.
 */
import { after } from "next/server";
import { enqueueRun, pendingFor, queueBusy, runningJobs, setPaused } from "@/server/queue/job-queue";
import { finishIfDone } from "@/server/services/run-service";
import { store } from "@/server/storage";

export const serverless = !!process.env.VERCEL;

const LEASE = "worker";
const TTL_MS = 30_000;
const OWNER = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const g = globalThis as { __prDriving?: boolean };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Work the queue for up to `budgetMs`, if no other instance is. Returns what happened.
 * Stops handing out jobs before the budget ends, so running jobs can finish and be stored.
 */
export async function drive(budgetMs = 240_000): Promise<"driven" | "busy elsewhere" | "already driving"> {
  if (g.__prDriving) return "already driving";
  g.__prDriving = true;
  try {
    if (!(await store.claimLease(LEASE, OWNER, TTL_MS))) return "busy elsewhere";
    const end = Date.now() + budgetMs;
    for (const run of await store.listRuns({ status: "collecting" })) {
      await enqueueRun(run.id);
      // Every answer already in (the instance that stored the last one died before closing the run).
      if (!pendingFor(run.id)) await finishIfDone(run.id);
    }
    if (serverless) setPaused(false);
    let renewed = Date.now();
    while (Date.now() < end && queueBusy(end)) {
      await sleep(1000);
      if (Date.now() - renewed > TTL_MS / 3) {
        if (!(await store.claimLease(LEASE, OWNER, TTL_MS))) break; // lost it: another instance is working
        renewed = Date.now();
      }
    }
    if (serverless) setPaused(true);
    // Let jobs already asked come back (a provider answer can take a while) before the process is frozen.
    for (let waited = 0; runningJobs() > 0 && waited < 40_000; waited += 500) await sleep(500);
    await store.releaseLease(LEASE, OWNER);
    return "driven";
  } finally {
    if (serverless) setPaused(true);
    g.__prDriving = false;
  }
}

/** Call from a route: on serverless hosting, keep this request alive after it answers to work the queue. */
export function wake() {
  if (!serverless) return;
  after(() => drive().catch((e) => console.error("[worker]", (e as Error).message)));
}
