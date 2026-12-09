import { recheckPages } from "@/server/services/responses";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/** Open (again) every page this run's answers cite, and record which brands each names. */
export const POST = (_req: Request, { params }: IdCtx) =>
  handle(async () => recheckPages((await params).id));
