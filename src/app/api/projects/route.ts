import { createProject, type ProjectInput } from "@/server/services/project-service";
import { store } from "@/server/storage";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

export const GET = () => handle(() => store.listProjects());

export const POST = (req: Request) => handle(async () => createProject((await req.json()) as ProjectInput));
