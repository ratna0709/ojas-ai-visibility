/**
 * Automatic, resumable background runner for Citation Intelligence.
 * Works reliably on:
 *  - Persistent Node/Docker servers (in-process loop)
 *  - Vercel serverless with QStash (QSTASH_TOKEN)
 *  - Vercel serverless WITHOUT QStash (immediate after() + signed self-chaining /api/worker/tick + /api/cron safety net)
 */
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { config } from "@/server/config";
import { store } from "@/server/storage";
import { startCitationIntelligence, stepCitationIntelligence } from "./citation-intelligence";

const LEASE = "ci-worker";
const TTL_MS = 35_000;
const OWNER = `ci-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const g = globalThis as { __ojasCiDriving?: boolean };

export function workerTickSecret(): string | null {
  if (config.workerTickSecret) return config.workerTickSecret;
  if (config.auth.secret) return createHmac("sha256", config.auth.secret).update("ojas-ci-worker-tick").digest("hex");
  return null;
}

function appBaseUrl(): string | null {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return null;
}

async function scheduleContinuation() {
  const base = appBaseUrl();
  if (!base) return;
  const tickUrl = `${base}/api/worker/tick`;
  const secret = workerTickSecret();

  if (config.qstashToken) {
    await fetch(`https://qstash.upstash.io/v2/publish/${tickUrl}`, {
      method: "POST",
      signal: AbortSignal.timeout(4000),
      headers: {
        authorization: `Bearer ${config.qstashToken}`,
        "content-type": "application/json",
        ...(secret ? { "Upstash-Forward-x-ojas-worker-secret": secret } : {}),
      },
      body: JSON.stringify({ source: "ci-runner" }),
    }).catch(() => {});
    return;
  }

  // Direct signed self-chaining when QStash is not configured.
  if (secret) {
    await fetch(tickUrl, {
      method: "POST",
      signal: AbortSignal.timeout(3000),
      headers: { "x-ojas-worker-secret": secret, "content-type": "application/json" },
      body: JSON.stringify({ source: "self-chain" }),
    }).catch(() => {});
  }
}

export async function driveCitationIntelligence(budgetMs = 45_000): Promise<"driven" | "busy" | "idle"> {
  if (g.__ojasCiDriving) return "busy";
  g.__ojasCiDriving = true;
  try {
    const active = await store.listActiveCitationIntelligence();
    if (!active.length) return "idle";
    if (!(await store.claimLease(LEASE, OWNER, TTL_MS))) return "busy";

    const deadline = Date.now() + budgetMs;
    try {
      while (Date.now() < deadline) {
        const jobs = await store.listActiveCitationIntelligence();
        if (!jobs.length) return "driven";
        for (const job of jobs) {
          if (Date.now() >= deadline) break;
          await store.claimLease(LEASE, OWNER, TTL_MS);
          await stepCitationIntelligence(job.runId, { budgetMs: Math.min(20_000, Math.max(5_000, deadline - Date.now())) });
        }
      }
    } finally {
      await store.releaseLease(LEASE, OWNER).catch(() => {});
    }

    const remaining = await store.listActiveCitationIntelligence();
    if (remaining.length > 0 && process.env.VERCEL) {
      await scheduleContinuation();
    }
    return "driven";
  } finally {
    g.__ojasCiDriving = false;
  }
}

/**
 * Trigger Citation Intelligence immediately after a run completes.
 * Safe to call multiple times (idempotent per runId).
 */
export async function triggerCitationIntelligence(runId: string) {
  await startCitationIntelligence(runId);
  if (process.env.VERCEL) {
    after(() => driveCitationIntelligence(45_000).catch((e) => console.error("[ci-runner]", e)));
  } else {
    void driveCitationIntelligence(300_000).catch((e) => console.error("[ci-runner]", e));
  }
}

