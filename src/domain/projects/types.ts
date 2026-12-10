import type { Topic } from "@/domain/prompts/prompt-set";
import type { Brand, Intent, Platform } from "@/domain/types";

/** A prompt the team writes or imports. Asked word for word on every check, never reworded. */
export interface CustomPrompt {
  id: string;
  text: string;
  /** Where it came from, e.g. "Client brief", "Search Console", "Reddit", "Sales calls". */
  source?: string;
  topic?: string;
  /** Detected from the wording when not given. */
  intent?: Intent;
}

export type Schedule = "off" | "daily" | "weekly";

/**
 * A client's ongoing research. The project fixes *what* is measured (brands, topics and
 * their prompt slots, platforms, market); each check is a dated Run created from it, with
 * fresh wording for every slot.
 */
export interface Project {
  id: string;
  name: string;
  createdAt: string;
  market: string;
  platforms: Platform[];
  brands: Brand[];
  topics: Topic[];
  /** One-keyword projects: 25 template prompts from this keyword's palette (topics are then unused). */
  keyword?: string;
  palette?: import("@/domain/prompts/ecosystem").Palette;
  /** Fixed so every check asks the same 25 prompts: changes over time are then real, not wording. */
  ecoSeed?: number;
  /** Own prompts, asked exactly as written. Count towards the 100-prompt limit. */
  customPrompts?: CustomPrompt[];
  attributes: string[];
  schedule: Schedule;
  /** "bank": varied rule-based wording; "ai": Claude rewrites it (falls back to bank). */
  wording: "bank" | "ai";
  /** ISO time the next scheduled check is due; absent when schedule is off. */
  nextCheckAt?: string;
  lastCheckAt?: string;
  checks: number;
  /** slotId -> pattern used in the latest check, so the next check rotates wording. */
  lastPatterns?: Record<string, string>;
  paused?: boolean;
}

export const SCHEDULE_MS: Record<Exclude<Schedule, "off">, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

export function nextDue(schedule: Schedule, from: Date): string | undefined {
  return schedule === "off" ? undefined : new Date(from.getTime() + SCHEDULE_MS[schedule]).toISOString();
}
