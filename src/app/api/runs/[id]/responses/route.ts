import { requireRun, store } from "@/server/storage";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

export const GET = (_: Request, { params }: IdCtx) =>
  handle(async () => {
    const { id } = await params;
    await requireRun(id);
    return store.listResponses(id);
  });
