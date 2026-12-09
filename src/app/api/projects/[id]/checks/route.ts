import { requireProject, startCheck } from "@/server/services/project-service";
import { wake } from "@/server/queue/worker";
import { store } from "@/server/storage";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";
// On serverless hosting this request stays alive after answering, to work the queue.
export const maxDuration = 300;

/** The project's checks, newest first. */
export const GET = (_: Request, { params }: IdCtx) =>
  handle(async () => {
    const { id } = await params;
    await requireProject(id);
    return (await store.listRuns({ projectId: id })).sort((a, b) => (b.checkNo ?? 0) - (a.checkNo ?? 0));
  });

/** Start a check now (fresh wording, collection starts immediately). */
export const POST = (_: Request, { params }: IdCtx) => handle(async () => {
    const run = await startCheck((await params).id, "manual");
    wake();
    return run;
  });
