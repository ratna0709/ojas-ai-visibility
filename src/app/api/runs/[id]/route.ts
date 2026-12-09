import { removeRun, updateRun } from "@/server/services/run-service";
import { requireRun } from "@/server/storage";
import { handle, type IdCtx } from "../../_http";

export const dynamic = "force-dynamic";

export const GET = (_: Request, { params }: IdCtx) => handle(async () => requireRun((await params).id));

/** Edit prompts, change status, or regenerate prompts (new seed or another template). */
export const PATCH = (req: Request, { params }: IdCtx) => handle(async () => updateRun((await params).id, await req.json()));

export const DELETE = (_: Request, { params }: IdCtx) =>
  handle(async () => {
    await removeRun((await params).id);
    return { ok: true };
  });
