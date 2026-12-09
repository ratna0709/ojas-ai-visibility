import type { ResearchSetup, TemplateVersion } from "@/domain/types";
import { resumeOnce } from "@/server/queue/job-queue";
import { createRun } from "@/server/services/run-service";
import { store } from "@/server/storage";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

export const GET = () =>
  handle(async () => {
    await resumeOnce();
    return store.listRuns();
  });

export const POST = (req: Request) =>
  handle(async () => {
    const body = (await req.json()) as { setup: ResearchSetup; templateVersion?: TemplateVersion };
    return createRun(body.setup, body.templateVersion);
  });
