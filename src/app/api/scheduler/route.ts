import { runDueChecks } from "@/server/scheduler";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

/** Start every due scheduled check now. The scheduler does this on its own; this is for cron hosts and testing. */
export const POST = () => handle(async () => ({ started: await runDueChecks() }));
