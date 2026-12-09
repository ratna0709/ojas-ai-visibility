import { NextResponse } from "next/server";
import { sameText } from "@/server/auth/session";
import { drive } from "@/server/queue/worker";
import { runDueChecks } from "@/server/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily job on serverless hosting (see vercel.json): starts the checks that are due and works
 * the queue, including jobs that were waiting for a free quota to reset. Vercel sends
 * `Authorization: Bearer <CRON_SECRET>`; without that secret set, nobody can call this.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !(await sameText(req.headers.get("authorization") ?? "", `Bearer ${secret}`))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const started = await runDueChecks();
  const worked = await drive(230_000);
  return NextResponse.json({ started, worked });
}
