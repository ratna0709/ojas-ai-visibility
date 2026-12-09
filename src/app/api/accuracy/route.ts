import { overallAccuracy } from "@/server/services/review-service";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

export const GET = () => handle(overallAccuracy);
