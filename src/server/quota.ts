/**
 * Keeps every live provider inside its free tier. Before a request is sent, it reserves one
 * unit of that provider's daily or monthly budget; if the budget is used up, the caller gets
 * the time the next period starts and the job waits until then. Nothing is ever sent past
 * the limit, so a schedule can never run into paid usage by accident.
 */
import { config } from "@/server/config";
import { store } from "@/server/storage";

export type QuotaKey = keyof typeof config.quotas;

/** Periods follow UTC, the way the providers reset their free quotas. */
function periodOf(period: "day" | "month", now: Date) {
  const iso = now.toISOString();
  return period === "day" ? iso.slice(0, 10) : iso.slice(0, 7);
}

function nextPeriodStart(period: "day" | "month", now: Date) {
  return period === "day"
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export async function reserve(key: QuotaKey, n = 1, now = new Date()): Promise<{ ok: true } | { ok: false; retryAt: Date }> {
  const q = config.quotas[key];
  const used = await store.useQuota(key, periodOf(q.period, now), n, q.limit);
  return used === null ? { ok: false, retryAt: nextPeriodStart(q.period, now) } : { ok: true };
}

export async function quotaStatus(now = new Date()) {
  const out: Record<string, { limit: number; period: "day" | "month"; used: number; resetsAt: string }> = {};
  for (const key of Object.keys(config.quotas) as QuotaKey[]) {
    const q = config.quotas[key];
    out[key] = { limit: q.limit, period: q.period, used: await store.quotaUsed(key, periodOf(q.period, now)), resetsAt: nextPeriodStart(q.period, now).toISOString() };
  }
  return out;
}

export class QuotaExhausted extends Error {
  constructor(
    readonly key: QuotaKey,
    readonly retryAt: Date,
  ) {
    super(`Free ${key} quota used up until ${retryAt.toISOString()}`);
  }
}

/** Give back a unit reserved for a request the provider refused: a refused request costs nothing. */
export async function release(key: QuotaKey, n = 1, now = new Date()) {
  const q = config.quotas[key];
  await store.useQuota(key, periodOf(q.period, now), -n, Number.MAX_SAFE_INTEGER);
}

/**
 * The provider refused the request. `permanent` (bad key, unknown model, bad request) means
 * retrying cannot help, so the job fails at once instead of burning attempts.
 */
export class ProviderRejected extends Error {
  readonly permanent: boolean;
  constructor(
    readonly provider: string,
    readonly status: number,
    detail: string,
  ) {
    super(`${provider} ${status}: ${detail}`);
    this.permanent = [400, 401, 403, 404].includes(status);
  }
}
