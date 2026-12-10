import { createProject, type ProjectInput } from "@/server/services/project-service";
import { store } from "@/server/storage";
import { handle } from "../_http";

export const dynamic = "force-dynamic";
// Building prompts makes up to two free AI calls; allow time for them on Vercel.
export const maxDuration = 300;

export const GET = () => handle(() => store.listProjects());

export const POST = (req: Request) => handle(async () => createProject((await req.json()) as ProjectInput));
