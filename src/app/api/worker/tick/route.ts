import { NextResponse } from "next/server";
import { after } from "next/server";
import { sameText } from "@/server/auth/session";
import { drive } from "@/server/queue/worker";
import { driveCitationIntelligence, workerTickSecret } from "@/server/services/ci-runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Signed continuation endpoint for resumable background jobs (works with or without QStash).
 */
export async function POST(req: Request) {
  const expected = workerTickSecret();
  const provided = req.headers.get("x-ojas-worker-secret") ?? "";
  if (!expected || !(await sameText(provided, expected))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }

  if (process.env.VERCEL) {
    after(async () => {
      await drive(120_000).catch(() => {});
      await driveCitationIntelligence(120_000).catch(() => {});
    });
    return NextResponse.json({ accepted: true });
  }

  const ci = await driveCitationIntelligence(120_000);
  return NextResponse.json({ accepted: true, ci });
}

