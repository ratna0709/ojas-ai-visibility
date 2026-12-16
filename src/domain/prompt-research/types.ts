/**
 * Prompt Research domain types: 8-step ordered workflow and modular source tracking.
 */
import type { Intent } from "@/domain/types";

export const PROMPT_RESEARCH_STEPS = [
  { step: 1, key: "website_crawl", label: "Website Crawl" },
  { step: 2, key: "category_extraction", label: "Category Extraction" },
  { step: 3, key: "seed_keywords", label: "Seed Keywords" },
  { step: 4, key: "sales_data", label: "Sales Team Data" },
  { step: 5, key: "review", label: "Review" },
  { step: 6, key: "site_search", label: "Website Search Bar Data" },
  { step: 7, key: "aggregator_data", label: "Aggregator Website Data" },
  { step: 8, key: "community_discussion", label: "Community Discussion" },
] as const;

export type PromptResearchStepKey = (typeof PROMPT_RESEARCH_STEPS)[number]["key"];

export type SourceAvailability = "available" | "needs_credentials" | "needs_approval" | "unavailable";

export type SourceStatus = "pending" | "running" | "complete" | "partial" | "skipped" | "failed";

export interface PromptResearchSourceStatus {
  sessionId: string;
  stepNumber: number;
  sourceKey: PromptResearchStepKey;
  availability: SourceAvailability;
  status: SourceStatus;
  availabilityNote?: string;
  stats: {
    itemsCollected: number;
    pagesCrawled?: number;
    failedUrls?: number;
    apiCallsUsed?: number;
  };
  updatedAt: string;
}

export type PromptResearchItemKind =
  | "category"
  | "seed_keyword"
  | "sales_note"
  | "search_query"
  | "aggregator"
  | "community"
  | "generated_prompt";

export interface PromptResearchItem {
  id: string;
  sessionId: string;
  kind: PromptResearchItemKind;
  selected: boolean;
  data: {
    text: string;
    category?: string;
    subcategory?: string;
    intent?: Intent;
    source: string;
    url?: string;
    notes?: string;
    normalizedKey?: string;
  };
}

export interface PromptResearchSession {
  id: string;
  projectId?: string;
  name: string;
  clientDomain: string;
  market: string;
  currentStep: number;
  status: "in_progress" | "review_ready" | "complete" | "failed";
  crawlJobId?: string;
  config: {
    maxCrawlPages: number;
    enableTavily: boolean;
  };
  createdAt: string;
  updatedAt: string;
}
