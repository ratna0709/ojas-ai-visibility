import { runReviews, saveReview } from "@/server/services/review-service";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/** Reviews of this run's answers, with the tool's accuracy against them. */
export const GET = (_: Request, { params }: IdCtx) => handle(async () => runReviews((await params).id));

/** Save one person's reading of one answer. */
export const PUT = (req: Request, { params }: IdCtx) => handle(async () => saveReview((await params).id, await req.json()));
