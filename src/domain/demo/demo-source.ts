/**
 * DemoSource: generates realistic, deterministic AI answers and citations.
 * Illustrative only. Not real measurements. Replaced by LiveSource later.
 */
import { analyzeAnswer } from "@/domain/analysis/answer-analysis";
import { classifyDomain, pageTypeFor } from "@/domain/classification/classify";
import { MANUAL_PLATFORMS, type Brand, type Citation, type Intent, type Platform, type Prompt, type Response, type Run, type SourceType } from "@/domain/types";

export const DEMO_BRANDS: Brand[] = [
  { name: "Garden Vareli", domain: "gardenvareli.com", aliases: ["Garden Vareli", "Garden"], role: "client" },
  { name: "Tantuja Weaves", domain: "tantujaweaves.example", aliases: ["Tantuja"], role: "competitor" },
  { name: "Rangrez House", domain: "rangrezhouse.example", aliases: ["Rangrez"], role: "competitor" },
  { name: "Sutraa Silks", domain: "sutraasilks.example", aliases: ["Sutraa"], role: "competitor" },
  { name: "Kaveri Drapes", domain: "kaveridrapes.example", aliases: ["Kaveri"], role: "competitor" },
];

export const DEMO_KEYWORDS = ["saree", "silk saree", "sarees online", "designer saree", "indian saree"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type W = Partial<Record<SourceType, number>>;
const INTENT_WEIGHTS: Record<Intent, W> = {
  Informational: { "Editorial / Publisher": 30, "UGC / Forum": 10, Video: 6, "Competitor site": 12, Reference: 36, Institutional: 4, "News / PR": 2 },
  Comparative: { "Editorial / Publisher": 35, "UGC / Forum": 25, Video: 5, Marketplace: 10, "Competitor site": 20, Reference: 5 },
  Instructional: { "Editorial / Publisher": 15, "UGC / Forum": 10, Video: 40, "Competitor site": 10, Reference: 20, Social: 5 },
  Commercial: { "Editorial / Publisher": 55, "UGC / Forum": 15, Marketplace: 10, "Competitor site": 15, Reference: 2, Social: 3 },
  Transactional: { "Editorial / Publisher": 18, "UGC / Forum": 4, Marketplace: 45, "Competitor site": 25, "Client site": 5, Social: 3 },
};
const PLATFORM_BOOST: Record<Platform, W> = {
  ChatGPT: { "Editorial / Publisher": 1.2 },
  Perplexity: { "UGC / Forum": 1.8 },
  Gemini: { Reference: 1.4, Video: 1.2 },
  "Google AI Overview": { Video: 1.6, "UGC / Forum": 1.2 },
  "Google AI Mode": { "Editorial / Publisher": 1.2, Marketplace: 1.1 },
  "Bing Copilot": { Marketplace: 1.5 },
  "OpenAI gpt-oss": { Reference: 1.3, "Editorial / Publisher": 1.1 },
  Claude: { "Editorial / Publisher": 1.3, Reference: 1.2 },
  Grok: { Social: 2, "News / PR": 1.3 },
  DeepSeek: { Reference: 1.3, "Editorial / Publisher": 1.1 },
};

const POOLS: Partial<Record<SourceType, string[]>> = {
  Marketplace: ["amazon.in", "myntra.com", "flipkart.com", "ajio.com", "nykaafashion.com"],
  "Editorial / Publisher": ["vogue.in", "femina.in", "elle.in", "grazia.co.in", "wedmegood.com", "sareesandstories.in", "thedrapediaries.com"],
  "UGC / Forum": ["reddit.com", "quora.com"],
  Video: ["youtube.com"],
  Reference: ["wikipedia.org", "britannica.com"],
  Social: ["pinterest.com", "instagram.com"],
  "News / PR": ["thehindu.com", "livemint.com"],
  Institutional: ["handlooms.nic.in"],
};
/** Unknown domains the dictionary does not know yet: classified by the (simulated) LLM tier. */
const LLM_GUESS: Record<string, { type: SourceType; confidence: number }> = {
  "sareesandstories.in": { type: "Editorial / Publisher", confidence: 0.91 },
  "thedrapediaries.com": { type: "Editorial / Publisher", confidence: 0.72 },
};

function pickWeighted<T extends string>(r: () => number, w: Partial<Record<T, number>>): T {
  const entries = Object.entries(w) as [T, number][];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  let x = r() * total;
  for (const [k, v] of entries) {
    x -= v;
    if (x <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

function titleFor(type: SourceType, intent: Intent, kw: string, brand?: Brand) {
  const K = kw.charAt(0).toUpperCase() + kw.slice(1);
  if (type === "Competitor site" || type === "Client site") return `${brand?.name}: ${K} collection`;
  if (type === "UGC / Forum") return `Where do you buy good ${kw}? Recommendations please`;
  if (type === "Video") return intent === "Instructional" ? `How to drape a ${kw} in 5 minutes` : `${K} haul and review`;
  if (type === "Marketplace") return intent === "Transactional" ? `Buy ${K} online at best price` : `${K} for women`;
  if (type === "Reference") return `${K}: history and types`;
  if (type === "News / PR") return `Handloom ${kw} sales rise this festive season`;
  if (type === "Institutional") return `Handloom ${kw} clusters of India`;
  if (type === "Social") return `${K} styling ideas`;
  switch (intent) {
    case "Commercial":
      return `Top 10 ${kw} brands to shop in 2026`;
    case "Transactional":
      return `Best places to buy ${kw} online`;
    case "Comparative":
      return `Silk vs georgette ${kw}: what to choose`;
    case "Instructional":
      return `${K} draping guide for beginners`;
    default:
      return `A complete guide to ${kw}`;
  }
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
}

const FEATURE_P: Partial<Record<SourceType, { client: number; comp: number }>> = {
  "Editorial / Publisher": { client: 0.1, comp: 0.5 },
  Marketplace: { client: 0.35, comp: 0.6 },
  "UGC / Forum": { client: 0.15, comp: 0.4 },
  Video: { client: 0.05, comp: 0.3 },
  Social: { client: 0.2, comp: 0.3 },
  "News / PR": { client: 0.1, comp: 0.3 },
};

export function generateResponses(run: Run): Response[] {
  const out: Response[] = [];
  for (const prompt of run.prompts)
    for (const platform of run.setup.platforms)
      for (let rep = 1; rep <= repeatsFor(platform); rep++) out.push(generateResponse(run, prompt, platform, rep));
  return out;
}

/** Gemini answers vary run to run, so it is sampled several times (3 unless the run says otherwise). */
export function repeatsFor(platform: Platform, run?: { geminiRepeats?: number }) {
  return platform === "Gemini" ? (run?.geminiRepeats ?? 3) : 1;
}

const BLURB = {
  pos: ["is a standout for {k}, praised for durable quality and good value", "is often recommended as the best all-round choice", "is a trusted favourite with excellent reviews", "is a reliable go-to with comfortable, well-made options"],
  neu: ["offers a wide range across price points", "sells mainly through its own website and marketplaces", "has a mid-range catalogue with regular sales", "covers most common sizes and styles"],
  neg: ["is popular but some buyers report complaints about sizing and slow delivery", "is overpriced for what you get, according to mixed reviews", "has inconsistent quality, so check return policies first", "lacks the range of bigger names and is not recommended for first-time buyers"],
};

/** Demo answer in the shape real assistants use: a short intro, then a list of brands with a line each. */
function demoListAnswer(prompt: Prompt, mentioned: string[], r: () => number) {
  const asList = r() < 0.7;
  const lines = mentioned.map((name) => {
    const x = r();
    const pool = x < 0.45 ? BLURB.pos : x < 0.8 ? BLURB.neu : BLURB.neg;
    return `${name} ${pool[Math.floor(r() * pool.length)].replace("{k}", prompt.keyword)}.`;
  });
  const intro = `For "${prompt.text}", here are the options people mention most.`;
  const outro = "Compare quality, price and return policies on brand websites and marketplaces before buying.";
  return asList ? [intro, ...lines.map((l, i) => `${i + 1}. ${l}`), outro].join("\n") : `${intro} ${lines.join(" ")} ${outro}`;
}

/** One answer for one prompt on one platform. Deterministic per run, so each queue job can run on its own. */
export function generateResponse(run: Run, prompt: Prompt, platform: Platform, rep: number): Response {
  const brands = run.setup.brands;
  const client = brands.find((b) => b.role === "client")!;
  const comps = brands.filter((b) => b.role === "competitor");
  const r = rng(hash(`${run.id}|${prompt.id}|${platform}|${rep}`));
  const aioPresent = platform !== "Google AI Overview" || r() < (prompt.intent === "Transactional" ? 0.55 : 0.8);
  const id = `${prompt.id}-${platform}-${rep}`;
  if (!aioPresent) {
    return { id, promptId: prompt.id, platform, repeatNo: rep, answer: "No AI Overview shown for this query.", brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: false, capture: "api", citations: [] };
  }
  const weights: W = { ...INTENT_WEIGHTS[prompt.intent] };
  for (const [k, v] of Object.entries(PLATFORM_BOOST[platform])) {
    const key = k as SourceType;
    if (weights[key]) weights[key] = weights[key]! * (v as number);
  }
  const n = 3 + Math.floor(r() * 5);
  const citations: Citation[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < n; i++) {
    const type = pickWeighted<SourceType>(r, weights);
    let domain: string;
    let brand: Brand | undefined;
    if (type === "Competitor site") {
      brand = comps[Math.floor(r() * comps.length)];
      domain = brand.domain;
    } else if (type === "Client site") {
      brand = client;
      domain = client.domain;
    } else {
      const pool = POOLS[type] ?? ["example.com"];
      domain = pool[Math.floor(r() * pool.length)];
    }
    const title = titleFor(type, prompt.intent, prompt.keyword, brand);
    let url = `https://${domain}/${slug(title)}`;
    if (domain === "reddit.com") url = `https://reddit.com/r/IndianFashion/comments/${Math.floor(r() * 1e6).toString(36)}/${slug(title)}`;
    if (domain === "youtube.com") url = `https://youtube.com/watch?v=${Math.floor(r() * 1e9).toString(36)}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const cls = classifyDomain(domain, brands, LLM_GUESS[domain]);
    const fp = FEATURE_P[cls.sourceType];
    const fetchFailed = r() < 0.06;
    const featuresClient = fetchFailed ? null : cls.sourceType === "Client site" ? true : fp ? r() < fp.client : false;
    const featuresCompetitors = fetchFailed || !fp ? (cls.sourceType === "Competitor site" && brand ? [brand.name] : []) : comps.filter(() => r() < fp.comp).map((c) => c.name);
    citations.push({ position: citations.length + 1, url, domain, title, sourceType: cls.sourceType, pageType: pageTypeFor(cls.sourceType, title), method: cls.method, confidence: cls.confidence, featuresClient, featuresCompetitors, checked: !fetchFailed, features: fetchFailed ? undefined : demoFeatures(cls.sourceType, url) });
  }
  const mentionP = prompt.intent === "Commercial" || prompt.intent === "Transactional" ? 1 : prompt.intent === "Comparative" ? 0.6 : 0.25;
  const mentioned = comps.filter(() => r() < 0.55 * mentionP).map((c) => c.name);
  const clientIn = r() < 0.2 * mentionP;
  if (clientIn) mentioned.splice(Math.floor(r() * (mentioned.length + 1)), 0, client.name);
  const answer = mentioned.length > 0 ? demoListAnswer(prompt, mentioned, r) : `${prompt.text.replace(/\?$/, "")}: here is an overview based on guides, community discussions and reference sources, covering materials, styles and how to choose.`;
  const brandInsights = analyzeAnswer(answer, brands);
  return {
    id,
    promptId: prompt.id,
    platform,
    repeatNo: rep,
    answer,
    brandsMentioned: brandInsights.map((b) => b.brand),
    clientMentioned: brandInsights.some((b) => b.brand === client.name),
    clientPosition: brandInsights.find((b) => b.brand === client.name)?.rank ?? null,
    aioPresent: true,
    capture: MANUAL_PLATFORMS.includes(platform) ? "manual" : "api",
    citations,
    brandInsights,
  };
}

/** Made-up page features for the demo: each website type has its own likely make-up; the same page always gets the same answer. */
const DEMO_FEATURES: Partial<Record<SourceType, Record<string, number>>> = {
  "Editorial / Publisher": { listicle: 0.85, multiBrand: 0.8, prices: 0.75, fresh: 0.7, author: 0.65, images: 0.9, prosCons: 0.45, longForm: 0.5, faq: 0.3 },
  "UGC / Forum": { questionTitle: 0.85, multiBrand: 0.6, fresh: 0.45, prices: 0.3, longForm: 0.25 },
  Video: { video: 1, howTo: 0.7, questionTitle: 0.4, fresh: 0.5 },
  Marketplace: { prices: 0.95, reviews: 0.9, images: 0.9, multiBrand: 0.5, comparison: 0.2 },
  "Competitor site": { prices: 0.8, images: 0.85, reviews: 0.6, faq: 0.45, fresh: 0.5 },
  "Client site": { prices: 0.8, images: 0.8, reviews: 0.3, fresh: 0.3 },
  Reference: { longForm: 0.8, images: 0.5, fresh: 0.4, comparison: 0.3 },
};
function demoFeatures(type: SourceType, url: string): string[] {
  const p = DEMO_FEATURES[type] ?? { fresh: 0.4, images: 0.4 };
  return Object.keys(p).filter((k) => hash(url + k) / 4294967296 < p[k]);
}
