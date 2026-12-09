/**
 * Checks applied to every prompt Claude writes before it is accepted.
 * Pure functions, no I/O: the same rules run in tests and on the server.
 */
import type { Brand, Prompt } from "@/domain/types";
import { classifyIntent, jaccard, toks } from "./engine";

export type PromptIssue = "empty" | "too-short" | "too-long" | "missing-keyword" | "brand-leak" | "near-duplicate" | "intent-drift";

/** Hard failures replace the text with the bank draft. Soft ones are kept and shown to the reviewer. */
export const HARD: PromptIssue[] = ["empty", "too-short", "too-long", "missing-keyword", "brand-leak", "near-duplicate"];

export function checkPrompt(candidate: string, slot: Prompt, accepted: string[], brands: Brand[]): PromptIssue[] {
  const text = candidate.trim();
  const issues: PromptIssue[] = [];
  if (!text) return ["empty"];
  const words = text.split(/\s+/).length;
  if (words < 4) issues.push("too-short");
  if (words > 40) issues.push("too-long");

  // Every word of the keyword must appear (plural/singular tolerant), so prompts stay on topic.
  const have = toks(text);
  const stem = (w: string) => w.replace(/(es|s)$/, "");
  const haveStems = new Set([...have].map(stem));
  if (![...toks(slot.keyword)].every((k) => have.has(k) || haveStems.has(stem(k)))) issues.push("missing-keyword");

  // Prompts must be brand-neutral, or they bias which brands the AI answers mention.
  const lower = text.toLowerCase();
  if (brands.some((b) => [b.name, ...b.aliases].some((n) => n.length > 2 && lower.includes(n.toLowerCase())))) issues.push("brand-leak");

  if (accepted.some((a) => jaccard(a, text) >= 0.6)) issues.push("near-duplicate");
  if (classifyIntent(text) !== slot.intent) issues.push("intent-drift");
  return issues;
}
