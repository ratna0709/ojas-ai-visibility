/**
 * Projection: what the client's mention rate could become if the plan is carried out.
 *
 * Measured: the baseline, the target pages, and which answers cite them without naming the
 * client ("reachable answers"). Assumed: the share of reachable answers that start naming
 * the client once it is on the cited page (the conversion rate), and how fast that happens
 * (the ramp). The result is an estimate to test against later checks, never a promise.
 */
import { answered } from "@/domain/analytics/analytics";
import { citedPages, normalizeUrl } from "@/domain/analytics/cited-pages";
import type { Brand, Prompt, Response, SourceType } from "@/domain/types";
import type { ScenarioName } from "./types";

/** Share of the full effect reached by the end of each month, 0 to 6. An assumption. */
export const RAMP = [0, 0.2, 0.5, 0.8, 0.9, 0.95, 1];
export const MAX_ACTIONS = 10;

export const PRESETS: Record<Exclude<ScenarioName, "Custom">, { pages: number; conversion: number; note: string }> = {
  Conservative: { pages: 2, conversion: 0.15, note: "Top 2 target pages per website type; 15% of reachable answers start naming the client." },
  Expected: { pages: 3, conversion: 0.3, note: "Top 3 target pages per website type; 30% of reachable answers start naming the client." },
  Optimistic: { pages: 5, conversion: 0.5, note: "Top 5 target pages per website type; 50% of reachable answers start naming the client." },
};

export interface ProjectionLever {
  type: SourceType;
  /** Target pages, most-cited first, each with the answers it could move. */
  pages: { url: string; title: string; reach: string[] }[];
}

export interface ProjectionBase {
  answers: number;
  /** Answers that already name the client. */
  named: number;
  baseline: number;
  /** Answers that cite no source at all: this model cannot move them. */
  unsourced: number;
  levers: ProjectionLever[];
}

export function projectionBase(rs: Response[], prompts: Prompt[], brands: Brand[]): ProjectionBase {
  const ans = answered(rs);
  const named = ans.filter((r) => r.clientMentioned);
  const open = ans.filter((r) => !r.clientMentioned);
  const reach = new Map<string, string[]>();
  for (const r of open) for (const k of new Set(r.citations.map((c) => normalizeUrl(c.url)))) reach.set(k, [...(reach.get(k) ?? []), r.id]);
  const levers = new Map<SourceType, ProjectionLever>();
  for (const p of citedPages(rs, prompts, brands)) {
    // Competitor and client sites are not pages the client can be added to.
    if (!p.gap || p.sourceType === "Competitor site" || p.sourceType === "Client site") continue;
    const ids = reach.get(p.url) ?? [];
    if (!ids.length) continue;
    const l = levers.get(p.sourceType) ?? { type: p.sourceType, pages: [] };
    if (l.pages.length < MAX_ACTIONS) l.pages.push({ url: p.url, title: p.title, reach: ids });
    levers.set(p.sourceType, l);
  }
  return {
    answers: ans.length,
    named: named.length,
    baseline: ans.length ? named.length / ans.length : 0,
    unsourced: ans.filter((r) => r.citations.length === 0).length,
    levers: [...levers.values()].sort((a, b) => b.pages.reduce((s, p) => s + p.reach.length, 0) - a.pages.reduce((s, p) => s + p.reach.length, 0)),
  };
}

export interface Projection {
  baseline: number;
  /** Distinct answers the chosen pages could move (an answer citing two chosen pages counts once). */
  reachable: number;
  lift: number;
  projected: number;
  low: number;
  high: number;
  /** Reachable answers each type adds on top of the types before it. */
  byType: { type: SourceType; pages: number; adds: number }[];
  path: { month: number; expected: number; low: number; high: number }[];
}

export function project(base: ProjectionBase, actions: Partial<Record<SourceType, number>>, conversion: number): Projection {
  const seen = new Set<string>();
  const byType = base.levers.map((l) => {
    const n = Math.max(0, Math.min(actions[l.type] ?? 0, l.pages.length));
    const before = seen.size;
    for (const p of l.pages.slice(0, n)) p.reach.forEach((id) => seen.add(id));
    return { type: l.type, pages: n, adds: seen.size - before };
  });
  const conv = Math.max(0, Math.min(1, conversion));
  const ceiling = base.answers ? seen.size / base.answers : 0;
  const at = (c: number) => base.baseline + ceiling * Math.max(0, Math.min(1, c));
  // Range: half to one and a half times the assumed conversion rate.
  const path = RAMP.map((f, month) => ({ month, expected: base.baseline + ceiling * conv * f, low: base.baseline + ceiling * Math.min(1, conv * 0.5) * f, high: base.baseline + ceiling * Math.min(1, conv * 1.5) * f }));
  return { baseline: base.baseline, reachable: seen.size, lift: ceiling * conv, projected: at(conv), low: at(conv * 0.5), high: at(conv * 1.5), byType, path };
}

export const presetActions = (base: ProjectionBase, pages: number): Partial<Record<SourceType, number>> => Object.fromEntries(base.levers.map((l) => [l.type, Math.min(pages, l.pages.length)]));

/** Where the saved projection says the rate should be `days` after it was saved. */
export function expectedAt(saved: { baseline: number; projected: number }, days: number) {
  const m = Math.max(0, Math.min(6, days / 30));
  const i = Math.floor(m);
  const f = RAMP[i] + ((RAMP[Math.min(6, i + 1)] - RAMP[i]) * (m - i));
  return saved.baseline + (saved.projected - saved.baseline) * f;
}
