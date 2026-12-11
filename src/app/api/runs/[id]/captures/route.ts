import { parseBulk } from "@/domain/capture/bulk";
import { responseFromPaste } from "@/domain/capture/response-builder";
import { generateResponse } from "@/domain/demo/demo-source";
import { MANUAL_PLATFORMS, type Platform } from "@/domain/types";
import { ValidationError } from "@/server/services/run-service";
import { storeResponse } from "@/server/services/responses";
import { requireRun, store } from "@/server/storage";
import { handle, type IdCtx } from "../../../_http";

export const dynamic = "force-dynamic";

/**
 * Save a manual capture: { platform, promptId, text }.
 * Or { demo: true } to fill every missing manual answer with demo data.
 * Each save touches only this run, so several people can capture in parallel.
 */
export const POST = (req: Request, { params }: IdCtx) =>
  handle(async () => {
    const { id } = await params;
    const body = (await req.json()) as { platform?: Platform; promptId?: string; text?: string; demo?: boolean; bulk?: string; answers?: { promptId: string; text: string }[] };
    const run = await requireRun(id);
    // Bulk import: a filled-in export sheet, or ChatGPT's conversations.json.
    // The browser parses big files (ChatGPT's export) and sends only the matched answers.
    if (body.bulk !== undefined || body.answers) {
      if (!body.platform || !MANUAL_PLATFORMS.includes(body.platform)) throw new ValidationError("Choose ChatGPT or Perplexity for the import");
      const parsed = body.answers ? { answers: body.answers, format: "answers" } : parseBulk(body.bulk ?? "", run.prompts);
      const answers = parsed.answers.filter((a) => run.prompts.some((p) => p.id === a.promptId) && a.text?.trim());
      const format = parsed.format;
      if (!answers.length) throw new ValidationError("No answers found: keep the === lines and paste each answer under ANSWER:");
      let citations = 0;
      for (const a of answers) {
        const prompt = run.prompts.find((p) => p.id === a.promptId)!;
        const r = responseFromPaste(run, prompt, body.platform, a.text);
        citations += r.citations.length;
        await storeResponse(id, r);
      }
      return { saved: answers.length, citations, format, missing: Math.max(0, run.prompts.length - new Set(answers.map((a) => a.promptId)).size) };
    }
    if (body.demo) {
      const have = await store.responseIds(id);
      const fill = run.setup.platforms
        .filter((p) => MANUAL_PLATFORMS.includes(p))
        .flatMap((platform) => run.prompts.map((prompt) => ({ platform, prompt })))
        .filter(({ platform, prompt }) => !have.has(`${prompt.id}-${platform}-1`))
        .map(({ platform, prompt }) => generateResponse(run, prompt, platform, 1));
      await store.putResponses(id, fill);
      return { saved: fill.length };
    }
    const prompt = run.prompts.find((p) => p.id === body.promptId);
    if (!prompt || !body.platform || !MANUAL_PLATFORMS.includes(body.platform) || !body.text?.trim()) throw new ValidationError("bad capture");
    await storeResponse(id, responseFromPaste(run, prompt, body.platform, body.text));
    return { saved: 1 };
  });
