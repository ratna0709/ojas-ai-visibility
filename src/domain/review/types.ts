import type { SourceType } from "@/domain/types";

export type Tone = "positive" | "neutral" | "negative";

/** What a person says one answer does with one tracked brand. */
export interface BrandLabel {
  named: boolean;
  /** Only when named. */
  recommended?: boolean;
  tone?: Tone;
}

/** One person's reading of one answer, made without seeing the tool's own calls. */
export interface Review {
  responseId: string;
  reviewer: string;
  at: string;
  /** Tracked brand name -> label. */
  brands: Record<string, BrandLabel>;
  /** Citation position -> the right website type. */
  sources?: Record<string, SourceType>;
}
