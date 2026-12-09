/**
 * Starts scheduled checks. Runs inside the server process (started from instrumentation.ts),
 * looks for due projects every PROMPT_RADAR_SCHEDULER_MS, and claims each due check
 * atomically before starting it, so several servers never start the same check twice.
 */
import { nextDue } from "@/domain/projects/types";
import { config } from "@/server/config";
import { resumeOnce } from "@/server/queue/job-queue";
import { dueProjects, startCheck } from "@/server/services/project-service";
import { store } from "@/server/storage";

const g = globalThis as { __prScheduler?: ReturnType<typeof setInterval> };

export async function runDueChecks(now = new Date()) {
  const started: string[] = [];
  for (const p of await dueProjects(now)) {
    if (!(await store.claimCheck(p.id, p.nextCheckAt!, nextDue(p.schedule, now)))) continue;
    try {
      const run = await startCheck(p.id, "schedule");
      started.push(run.id);
    } catch (e) {
      console.error(`[scheduler] check for ${p.id} failed to start:`, (e as Error).message);
    }
  }
  return started;
}

export function startScheduler() {
  if (g.__prScheduler) return;
  // Pick up runs left "collecting" by a restart, then check for due projects on an interval.
  resumeOnce().catch(() => {});
  g.__prScheduler = setInterval(() => {
    runDueChecks().catch((e) => console.error("[scheduler]", (e as Error).message));
  }, config.schedulerIntervalMs);
}
