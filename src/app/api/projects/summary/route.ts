import { projectSummaries } from "@/server/services/project-service";
import { handle } from "../../_http";

export const dynamic = "force-dynamic";

export const GET = () => handle(() => projectSummaries());
