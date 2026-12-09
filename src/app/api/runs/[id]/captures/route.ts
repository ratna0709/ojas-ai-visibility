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
    const body = (await req.json()) as { platform?: Platform; promptId?: string; text?: string; demo?: boolean };
    const run = await requireRun(id);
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
