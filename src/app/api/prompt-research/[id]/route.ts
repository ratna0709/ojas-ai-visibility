import { handle, type IdCtx } from "../../_http";
import { store } from "@/server/storage";
import {
  generatePromptsFromResearch,
  importSalesFileOrText,
  runPromptResearchStep,
  sendApprovedPromptsToProject,
} from "@/server/services/prompt-research";
import type { PromptResearchItem } from "@/domain/prompt-research/types";

export const dynamic = "force-dynamic";

export const GET = (_req: Request, { params }: IdCtx) =>
  handle(async () => {
    const id = (await params).id;
    const session = await store.getPromptResearchSession(id);
    if (!session) throw new Error("Session not found");
    const sources = await store.listPromptResearchSources(id);
    const items = await store.listPromptResearchItems(id);
    const crawlJob = session.crawlJobId ? await store.getCrawlJob(session.crawlJobId) : undefined;
    const failedUrls = session.crawlJobId
      ? (await store.listCrawlUrls(session.crawlJobId))
          .filter((u) => u.status === "failed" || u.status === "skipped")
          .slice(0, 30)
          .map((u) => ({ url: u.url, error: u.error ?? u.status }))
      : [];
    return { session, sources, items, crawlJob: crawlJob ?? null, failedUrls };
  });

export const POST = (req: Request, { params }: IdCtx) =>
  handle(async () => {
    const id = (await params).id;
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const text = form.get("text");
      if (file instanceof File) {
        const buf = Buffer.from(await file.arrayBuffer());
        const items = await importSalesFileOrText(id, { buffer: buf, filename: file.name });
        return { imported: items.length };
      }
      if (typeof text === "string") {
        const items = await importSalesFileOrText(id, { text });
        return { imported: items.length };
      }
      throw new Error("No file or text provided");
    }

    const body = (await req.json()) as {
      action: "run_step" | "import_text" | "update_items" | "generate_prompts" | "send_to_project";
      stepNumber?: number;
      text?: string;
      items?: PromptResearchItem[];
      projectId?: string;
    };

    if (body.action === "run_step") {
      if (!body.stepNumber) throw new Error("stepNumber is required");
      return await runPromptResearchStep(id, body.stepNumber);
    }
    if (body.action === "import_text") {
      const items = await importSalesFileOrText(id, { text: body.text ?? "" });
      return { imported: items.length };
    }
    if (body.action === "update_items" && Array.isArray(body.items)) {
      await store.putPromptResearchItems(id, body.items);
      return { updated: body.items.length };
    }
    if (body.action === "generate_prompts") {
      const prompts = await generatePromptsFromResearch(id);
      return { prompts };
    }
    if (body.action === "send_to_project") {
      if (!body.projectId) throw new Error("projectId is required");
      return await sendApprovedPromptsToProject(id, body.projectId);
    }
    throw new Error("Unknown action");
  });

