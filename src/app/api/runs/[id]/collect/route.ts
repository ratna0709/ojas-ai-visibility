import { retry, startCollection } from "@/server/services/run-service";
import { wake } from "@/server/queue/worker";
import { requireRun } from "@/server/storage";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";
// On serverless hosting this request stays alive after answering, to work the queue.
export const maxDuration = 300;

/** Start collection (the run's jobs go on the shared queue), or `?retry=1` for failed jobs. */
export const POST = (req: Request, { params }: IdCtx) =>
  handle(async () => {
    const { id } = await params;
    await requireRun(id);
    const queued = new URL(req.url).searchParams.get("retry") ? await retry(id) : await startCollection(id);
    wake();
    return { queued };
  });
