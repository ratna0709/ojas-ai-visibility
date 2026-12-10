import type { Plan } from "@/domain/plan/types";
export const INTENTS = [
  "Informational",
  "Comparative",
  "Instructional",
  "Commercial",
  "Transactional",
] as const;
export type Intent = (typeof INTENTS)[number];

export const PLATFORMS = [
  "ChatGPT",
  "Perplexity",
  "Gemini",
  "Google AI Overview",
  "Google AI Mode",
  "Bing Copilot",
  "OpenAI gpt-oss",
  "Claude",
  "Grok",
  "DeepSeek",
] as const;
export type Platform = (typeof PLATFORMS)[number];

/** No free API: the team pastes these answers in. See domain/platforms.ts for every platform. */
export const MANUAL_PLATFORMS: Platform[] = ["ChatGPT", "Perplexity", "Claude", "Grok", "DeepSeek"];

export const SOURCE_TYPES = [
  "Client site",
  "Competitor site",
  "Marketplace",
  "Editorial / Publisher",
  "UGC / Forum",
  "Video",
  "Social",
  "Reference",
  "News / PR",
  "Institutional",
  "Other",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export type PageType =
  | "Product page"
  | "Category page"
  | "Blog or guide"
  | "Listicle"
  | "Forum thread"
  | "Video"
  | "News article"
  | "Other";

export type ClassMethod = "brand" | "dictionary" | "rule" | "page" | "llm" | "human";

export interface Brand {
  name: string;
  domain: string;
  aliases: string[];
  role: "client" | "competitor";
}

export interface Prompt {
  id: string;
  intent: Intent;
  keyword: string;
  patternNo: number;
  text: string;
  /** v2: pattern id from the bank, plus the persona / phrasing style used. */
  patternId?: string;
  style?: string;
  persona?: string | null;
  /** Project prompts: topic group and the stable slot (topic + keyword + intent) the wording fills. */
  topic?: string;
  slotId?: string;
  /** Who wrote the final text: fixed template, v2 bank, Claude, or bank after Claude's text failed checks. */
  origin?: "template" | "bank" | "llm" | "llm-fallback" | "custom";
  /** Own prompts: where the question came from (e.g. "Client brief", "Search Console", "Reddit"). */
  source?: string;
  /** Names a tracked brand, so it is left out of visibility metrics (it would inflate them). */
  branded?: boolean;
  /** Ecosystem prompts: template tags, slot values (Prefix, USP, Product noun, Attribute, Suffix), QA and volume. */
  tags?: import("@/domain/prompts/ecosystem").EcoTags;
  build?: string[];
  qa?: import("@/domain/prompts/ecosystem").EcoQa;
  searchVolume?: string;
}

/** v1 = fixed template; v2 = varied bank, seeded per run; v3 = v2 slots rewritten by Claude. */
/** eco = one keyword -> 25 prompts from the Prompt Intent Ecosystem template (default). */
export type TemplateVersion = "v1" | "v2" | "v3" | "eco";

export interface Citation {
  position: number;
  url: string;
  domain: string;
  title: string;
  sourceType: SourceType;
  pageType: PageType;
  method: ClassMethod;
  confidence: number;
  featuresClient: boolean | null; // null = page could not be fetched
  featuresCompetitors: string[];
  /** true: the page was opened and read; false: it could not be read; absent: not tried. */
  checked?: boolean;
  /** The link as cited, when it was a redirect that we resolved to `url`. */
  citedAs?: string;
  /** What the page is built like (keys of PAGE_FEATURES); set only when the page was read. */
  features?: string[];
}

/** How one answer treats one tracked brand (see domain/analysis/answer-analysis). */
export interface BrandInsight {
  brand: string;
  /** 1 = the first tracked brand named in the answer. */
  rank: number;
  /** Put forward as a pick, not just mentioned. */
  recommended: boolean;
  /** -1 (negative) to 1 (positive). */
  sentiment: number;
  /** Passage from the answer the judgement is based on (verbatim). */
  evidence: string;
  method: "rules" | "llm";
}

export interface Response {
  id: string;
  promptId: string;
  platform: Platform;
  repeatNo: number;
  answer: string;
  brandsMentioned: string[];
  clientMentioned: boolean;
  clientPosition: number | null;
  aioPresent: boolean;
  capture: "api" | "manual";
  citations: Citation[];
  /** Per-brand rank, recommendation and sentiment. Older stored answers may lack it. */
  brandInsights?: BrandInsight[];
}

export interface ResearchSetup {
  name: string;
  keywords: string[];
  attributes: string[];
  market: string;
  platforms: Platform[];
  brands: Brand[];
}

export type RunStatus = "draft" | "prompts-approved" | "collecting" | "complete";

export interface Run {
  id: string;
  createdAt: string;
  setup: ResearchSetup;
  prompts: Prompt[];
  status: RunStatus;
  isDemo: boolean;
  templateVersion?: TemplateVersion;
  /** Seed for the v2 pattern picker; frozen once prompts are approved. */
  seed?: number;
  /** How the prompts were produced (e.g. how many Claude wrote), shown on the prompts screen. */
  promptNote?: string;
  /** Times Gemini is asked each prompt in this run (fixed at creation). */
  geminiRepeats?: number;
  /** Set when this run is a check of a project. */
  projectId?: string;
  checkNo?: number;
  trigger?: "schedule" | "manual";
  completedAt?: string;
  /** Tasks and the saved target made from this run (see domain/plan). */
  plan?: Plan;
  /** Ecosystem runs: the modifier palette the prompts were built from (editable while draft). */
  palette?: import("@/domain/prompts/ecosystem").Palette;
}

export type JobState = "queued" | "running" | "done" | "failed";

export interface PlatformProgress {
  platform: Platform;
  total: number;
  done: number;
  failed: number;
  manual: boolean;
}

export interface RunProgress {
  runId: string;
  status: RunStatus;
  platforms: PlatformProgress[];
  /** Jobs from other runs ahead in the shared queue (for "you are not waiting" visibility). */
  queuedGlobal: number;
  capturedKeys: string[];
}
