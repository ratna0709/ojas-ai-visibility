import { repeatsFor } from "@/domain/demo/demo-source";
import { MANUAL_PLATFORMS, type PlatformProgress } from "@/domain/types";
import { queueStats, resumeOnce } from "@/server/queue/job-queue";
import { wake } from "@/server/queue/worker";
import { requireRun, store } from "@/server/storage";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";
// On serverless hosting this request stays alive after answering, to work the queue.
export const maxDuration = 300;

export const GET = (_: Request, { params }: IdCtx) =>
  handle(async () => {
    await resumeOnce();
    wake();
    const { id } = await params;
    const run = await requireRun(id);
    const [ids, failures] = await Promise.all([store.responseIds(id), store.listFailures(id)]);
    // Answer ids are `${promptId}-${platform}-${repeat}`: progress needs only the ids, not the answers.
    const platformOf = (key: string) => run.setup.platforms.find((p) => key.includes(`-${p}-`));
    const keys = [...ids];
    const platforms: PlatformProgress[] = run.setup.platforms.map((platform) => ({
      platform,
      manual: MANUAL_PLATFORMS.includes(platform),
      total: run.prompts.length * (MANUAL_PLATFORMS.includes(platform) ? 1 : repeatsFor(platform, run)),
      done: keys.filter((k) => platformOf(k) === platform).length,
      failed: Object.keys(failures).filter((k) => platformOf(k) === platform).length,
    }));
    const capturedKeys = keys
      .filter((k) => MANUAL_PLATFORMS.includes(platformOf(k)!))
      .map((k) => {
        const pl = platformOf(k)!;
        return `${pl}|${k.slice(0, k.indexOf(`-${pl}-`))}`;
      });
    return { runId: id, status: run.status, platforms, capturedKeys, failures, queue: queueStats(id) };
  });
