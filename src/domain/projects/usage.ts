/**
 * How many free-tier requests a project uses, so it can be sized to fit before it runs.
 * AI Overview can need a follow-up search, counted here as the worst case.
 */
import { PLATFORM_INFO, type Provider } from "@/domain/platforms";
import type { Platform } from "@/domain/types";
import type { Schedule } from "./types";

export type Quotas = Record<Provider, { limit: number; period: "day" | "month" }>;

const CHECKS_PER_MONTH: Record<Schedule, number> = { daily: 30, weekly: 4.3, off: 1 };

const NAMES: Record<Provider, string> = { gemini: "Gemini", serpapi: "SerpApi", groq: "Groq" };

/** Free requests one check uses, per provider. Manual platforms use none. */
export function requestsPerCheck(prompts: number, platforms: Platform[], geminiRepeats: number) {
  const out: Record<Provider, number> = { gemini: 0, serpapi: 0, groq: 0 };
  for (const p of platforms) {
    const info = PLATFORM_INFO[p];
    if (info.how !== "live" || !info.provider) continue;
    out[info.provider] += prompts * (p === "Gemini" ? geminiRepeats : (info.cost ?? 1));
  }
  return out;
}

/** Plain-language fit of a project against the free quotas. */
export function freeTierFit(prompts: number, platforms: Platform[], schedule: Schedule, geminiRepeats: number, q: Partial<Quotas>) {
  const per = requestsPerCheck(prompts, platforms, geminiRepeats);
  const notes: { provider: Provider; perCheck: number; perMonth: number; ok: boolean; text: string }[] = [];
  for (const provider of Object.keys(per) as Provider[]) {
    const perCheck = per[provider];
    if (!perCheck || !q[provider]) continue;
    const perMonth = Math.round(perCheck * CHECKS_PER_MONTH[schedule]);
    const { limit, period } = q[provider]!;
    const name = NAMES[provider];
    if (period === "day") {
      const days = Math.ceil(perCheck / limit);
      const ok = days <= 1;
      notes.push({ provider, perCheck, perMonth, ok, text: ok ? `${name}: ${perCheck} requests per check, within the free ${limit}/day.` : `${name}: ${perCheck} requests per check against a free ${limit}/day, so each check takes about ${days} days to finish.` });
    } else {
      const ok = perMonth <= limit;
      notes.push({ provider, perCheck, perMonth, ok, text: ok ? `${name}: about ${perMonth} searches a month, within the free ${limit}/month.` : `${name}: about ${perMonth} searches a month against a free ${limit}/month. Checks pause when it runs out and continue next month. Use fewer prompts, fewer search-based platforms or a slower schedule to stay inside it.` });
    }
  }
  return notes;
}
