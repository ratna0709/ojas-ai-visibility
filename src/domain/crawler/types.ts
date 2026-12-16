/**
 * Shared crawler domain types: jobs, discovered URLs, and full extracted page content.
 */

export type CrawlScope = "site" | "citations";

export type CrawlJobStatus = "pending" | "running" | "complete" | "failed" | "paused";

export type CrawlUrlStatus = "pending" | "in_progress" | "done" | "failed" | "skipped";

export interface CrawlJobConfig {
  /** Entry URLs for "citations" or root URL for "site". */
  seeds: string[];
  /** Restrict multi-page site crawl to these hostnames (normalized, no www). */
  allowedDomains?: string[];
  maxPages: number;
  maxDepth: number;
  /** Respect robots.txt (always true unless explicitly overridden for owned sites). */
  respectRobots: boolean;
  /** Minimum delay between requests to the same host in ms. */
  rateLimitMs: number;
  /** Prefer Crawl4AI sidecar when available; falls back to built-in Node crawler. */
  useBrowserWhenAvailable?: boolean;
  /** Cache scope key for extracted_pages: projectId/runId or "public-citation". */
  cacheScopeKey: string;
  /** True only for public unauthenticated citation URLs. */
  isPublicCitation?: boolean;
}

export interface CrawlJobProgress {
  totalDiscovered: number;
  completed: number;
  failed: number;
  skipped: number;
  pending: number;
  needsJsCount: number;
  lastError?: string;
}

export interface CrawlJob {
  id: string;
  projectId?: string;
  runId?: string;
  scope: CrawlScope;
  status: CrawlJobStatus;
  config: CrawlJobConfig;
  progress: CrawlJobProgress;
  createdAt: string;
  updatedAt: string;
}

export interface CrawlUrlRecord {
  jobId: string;
  urlHash: string;
  url: string;
  normalizedUrl: string;
  depth: number;
  status: CrawlUrlStatus;
  httpStatus?: number;
  retries: number;
  error?: string;
  needsJs: boolean;
  discoveredFrom?: string;
  updatedAt: string;
}

export interface PageSection {
  level: 1 | 2 | 3 | 4;
  heading: string;
  paragraphs: string[];
}

export interface PageFaq {
  question: string;
  answer: string;
  source: "schema" | "dom";
}

export interface PageTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface PageMetadata {
  description?: string;
  canonicalUrl?: string;
  language?: string;
  publishedAt?: string;
  modifiedAt?: string;
  author?: string;
  schemaTypes: string[];
  ogType?: string;
  wordCount: number;
  imageCount: number;
  hasVideo: boolean;
}

export interface ExtractedPage {
  /** Strict tenant/project/run isolation key, or "public-citation" for verified public citations. */
  scopeKey: string;
  urlHash: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  contentHash: string;
  isPublicCitation: boolean;
  title: string;
  /** Clean full extracted prose content. */
  fullText: string;
  /** Structured markdown representation of the page content. */
  markdown: string;
  metadata: PageMetadata;
  sections: PageSection[];
  faqs: PageFaq[];
  tables: PageTable[];
  lists: string[][];
  entities: string[];
  topics: string[];
  internalLinks: string[];
  extractor: "crawl4ai" | "node";
  needsJs: boolean;
  fetchedAt: string;
}

export interface JobLog {
  id: string;
  projectId?: string;
  runId?: string;
  jobType: "crawl" | "citation-intelligence" | "prompt-research";
  refId: string;
  level: "info" | "warn" | "error";
  message: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}
