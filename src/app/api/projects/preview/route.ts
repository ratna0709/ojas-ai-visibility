import type { Topic } from "@/domain/prompts/prompt-set";
import { previewSlots } from "@/server/services/project-service";
import { handle } from "../../_http";

export const dynamic = "force-dynamic";

/** How many prompts a set of topics makes (limit 100), without saving anything. */
export const POST = (req: Request) => handle(async () => previewSlots(((await req.json()) as { topics: Topic[] }).topics ?? []));
