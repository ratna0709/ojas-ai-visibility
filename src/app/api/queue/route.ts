import { NextResponse } from "next/server";
import { queueStats, resumeOnce } from "@/server/queue/job-queue";

export const dynamic = "force-dynamic";

export async function GET() {
  await resumeOnce();
  return NextResponse.json(queueStats());
}
