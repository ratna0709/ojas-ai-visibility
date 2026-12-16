import { handle, type IdCtx } from "../../../_http";
import { store } from "@/server/storage";
import { stepCitationIntelligence } from "@/server/services/citation-intelligence";
import { triggerCitationIntelligence } from "@/server/services/ci-runner";

export const dynamic = "force-dynamic";

export const GET = (_req: Request, { params }: IdCtx) =>
  handle(async () => {
    const runId = (await params).id;
    const report = await store.getCitationIntelligence(runId);
    const citationPages = await store.listCitationPages(runId);
    const answerAnalyses = await store.listAnswerAnalyses(runId);
    const logs = await store.listJobLogs("citation-intelligence", runId);
    return { report: report ?? null, citationPages, answerAnalyses, logs };
  });

export const POST = (req: Request, { params }: IdCtx) =>
  handle(async () => {
    const runId = (await params).id;
    const body = (await req.json().catch(() => ({}))) as { action?: "start" | "step" };
    if (body.action === "step") {
      const report = await stepCitationIntelligence(runId, { budgetMs: 25_000 });
      return { report };
    }
    await triggerCitationIntelligence(runId);
    const report = await store.getCitationIntelligence(runId);
    return { report: report ?? null };
  });

