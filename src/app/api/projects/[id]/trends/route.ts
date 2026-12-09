import { trends } from "@/server/services/project-service";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/** Brand metrics per completed check, with 95% ranges. */
export const GET = (_: Request, { params }: IdCtx) => handle(async () => trends((await params).id));
