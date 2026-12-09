import { getFindings } from "@/server/services/run-service";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/** Summary findings (Claude-written and number-checked, or rule-based). */
export const GET = (_: Request, { params }: IdCtx) => handle(async () => getFindings((await params).id));
