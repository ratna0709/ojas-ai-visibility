/**
 * Citation Intelligence domain types: page analysis, LLM answer analysis,
 * combined patterns, and client-site gap recommendations.
 */
import type { PageType, Platform, SourceType } from "@/domain/types";

export type CitationIntelStatus = "pending" | "crawling_citations" | "analyzing_pages" | "analyzing_answers" | "crawling_client" | "synthesizing" | "complete" | "failed";

export interface DeepPageAnalysis {
  summary: string;
  primaryTopic: string;
  contentAngle: string;
  structuralStrengths: string[];
  keyClaims: string[];
  entitiesMentioned: string[];
  /** Why AI engines may find this page useful as a reference (correlational observation). */
  citationSignals: string[];
  analyzedBy: "gemini" | "rules";
}

export interface CitationPageRecord {
  runId: string;
  responseId: string;
  promptId: string;
  platform: Platform;
  scopeKey: string;
  urlHash: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  position: number;
  sourceType: SourceType;
  pageType: PageType;
  topic: string;
  isRepresentative: boolean;
  features: string[];
  deepAnalysis?: DeepPageAnalysis;
}

export interface AnswerAnalysisRecord {
  runId: string;
  responseId: string;
  promptId: string;
  platform: Platform;
  structure: {
    format: "list" | "comparison" | "prose" | "how-to" | "mixed";
    hasHeadings: boolean;
    hasBullets: boolean;
    hasTable: boolean;
    wordCount: number;
  };
  topics: string[];
  entities: string[];
  explanations: string[];
  comparisons: string[];
  patterns: string[];
  analyzedBy: "gemini" | "rules";
  analyzedAt: string;
}

export interface CombinedPattern {
  id: string;
  category: "structure" | "topic" | "faq" | "comparison" | "product_info" | "freshness" | "evidence";
  title: string;
  description: string;
  citationSupportCount: number;
  answerSupportCount: number;
  platforms: Platform[];
  exampleUrls: string[];
}

export type RecommendationAction = "add" | "improve" | "restructure" | "create";

export interface CitationRecommendation {
  id: string;
  priority: "High" | "Medium" | "Low";
  action: RecommendationAction;
  title: string;
  rationale: string;
  /** Evidence from cited pages and LLM answers (correlational, not causal). */
  evidence: string[];
  /** Example cited source URLs showing where this content pattern was observed. */
  referenceUrls?: { url: string; platform?: Platform; title?: string }[];
  affectedClientUrls: string[];
  missingElements: string[];
  targetTopics: string[];
}

export interface CitationIntelCoverage {
  totalCitations: number;
  uniqueUrls: number;
  crawledUrls: number;
  failedUrls: number;
  needsJsUrls: number;
  representativePagesAnalyzed: number;
  answersAnalyzed: number;
  clientPagesCrawled: number;
  failedUrlList: { url: string; error: string }[];
}

export interface CitationIntelligenceReport {
  runId: string;
  projectId?: string;
  status: CitationIntelStatus;
  citationCrawlJobId?: string;
  clientCrawlJobId?: string;
  combinedPatterns: CombinedPattern[];
  recommendations: CitationRecommendation[];
  coverage: CitationIntelCoverage;
  /** Explicit methodological note: patterns are correlational, never causal guarantees. */
  disclaimer: string;
  error?: string;
  updatedAt: string;
}
