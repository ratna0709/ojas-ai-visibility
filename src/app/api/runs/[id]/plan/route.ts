import { planView, savePlan } from "@/server/services/plan-service";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/** Tasks and saved projection of this run, the client's own page make-up, and later checks. */
export const GET = (_: Request, { params }: IdCtx) => handle(async () => planView((await params).id));

/** Replace the plan (tasks and saved projection). Returns the run. */
export const PUT = (req: Request, { params }: IdCtx) => handle(async () => savePlan((await params).id, await req.json()));
