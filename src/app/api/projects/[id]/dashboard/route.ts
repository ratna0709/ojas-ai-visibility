import { projectDashboard } from "@/server/services/project-service";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

export const GET = (_: Request, { params }: IdCtx) => handle(async () => projectDashboard((await params).id));
