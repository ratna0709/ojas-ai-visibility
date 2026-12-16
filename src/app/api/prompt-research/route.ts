import { handle } from "../_http";
import { store } from "@/server/storage";
import { createPromptResearchSession } from "@/server/services/prompt-research";

export const dynamic = "force-dynamic";

export const GET = () =>
  handle(async () => {
    const sessions = await store.listPromptResearchSessions();
    return { sessions };
  });

export const POST = (req: Request) =>
  handle(async () => {
    const body = (await req.json()) as { name?: string; clientDomain?: string; market?: string; projectId?: string; maxCrawlPages?: number };
    if (!body.clientDomain?.trim()) throw new Error("clientDomain is required");
    const session = await createPromptResearchSession({
      name: body.name ?? body.clientDomain,
      clientDomain: body.clientDomain,
      market: body.market,
      projectId: body.projectId,
      maxCrawlPages: body.maxCrawlPages,
    });
    return { session };
  });

