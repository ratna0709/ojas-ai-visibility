import { removeProject, requireProject, updateProject } from "@/server/services/project-service";
import { handle, type IdCtx } from "../../_http";

export const dynamic = "force-dynamic";
// Building prompts makes up to two free AI calls; allow time for them on Vercel.
export const maxDuration = 300;

export const GET = (_: Request, { params }: IdCtx) => handle(async () => requireProject((await params).id));

/** Edit settings: brands, topics, platforms, schedule, wording, paused. */
export const PATCH = (req: Request, { params }: IdCtx) => handle(async () => updateProject((await params).id, await req.json()));

/** `?checks=1` also deletes the project's checks. */
export const DELETE = (req: Request, { params }: IdCtx) =>
  handle(async () => {
    await removeProject((await params).id, new URL(req.url).searchParams.get("checks") === "1");
    return { ok: true };
  });
