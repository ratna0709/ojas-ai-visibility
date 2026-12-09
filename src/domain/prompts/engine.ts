import { INTENTS, type Intent, type Prompt, type TemplateVersion } from "@/domain/types";

/**
 * Prompt Intent Ecosystem.
 *
 * v1: the original fixed template (5 patterns per intent). Same inputs always give the
 *     same 25 prompts. Kept so older runs and monthly re-runs stay comparable.
 *
 * v2: a larger pattern bank (14+ patterns per intent across several phrasing styles),
 *     optional personas and real-life constraints, chosen with a per-run seed.
 *     Two clients with the same keywords get different prompt sets, and the set does
 *     not follow one recognisable template, so other tools that learn a fixed pattern
 *     cannot mirror it. Once approved, the prompts are frozen on the run, so monthly
 *     re-runs still use identical wording.
 */
export const TEMPLATE_VERSION = "v1";
export const LATEST_TEMPLATE: TemplateVersion = "v2";

export const TEMPLATE: Record<Intent, string[]> = {
  Informational: [
    "What are the different types of {keyword}?",
    "What is the history of {keyword} in India?",
    "What makes a {attribute} {keyword} special?",
    "What should I know before choosing a {keyword}?",
    "Why is {keyword} so popular in India?",
  ],
  Comparative: [
    "{attribute} vs cotton {keyword}: which is better?",
    "Which is better for buying {keyword}, brand websites or marketplaces?",
    "Handloom or powerloom {keyword}: what is the difference?",
    "Is a {attribute} {keyword} better than a lehenga for a wedding?",
    "Online vs offline shopping for {keyword}: which is better?",
  ],
  Instructional: [
    "How to drape a {keyword} step by step",
    "How to care for a {attribute} {keyword} at home",
    "How to choose the right {keyword} for my body type",
    "How to style a {keyword} for office wear",
    "How to identify a pure {attribute} {keyword}",
  ],
  Commercial: [
    "Best {keyword} brands in India",
    "Top brands for {attribute} {keyword}",
    "Which brand makes the best {keyword} for weddings?",
    "Most trusted {keyword} brands with good reviews",
    "Best affordable {keyword} brands",
  ],
  Transactional: [
    "Buy {keyword} under ₹2,000",
    "Where can I buy {attribute} {keyword} with fast delivery?",
    "Best website to order {keyword} with easy returns",
    "{keyword} sale offers today",
    "Where to buy {keyword} with cash on delivery",
  ],
};

export const DEFAULT_ATTRIBUTES = ["silk", "georgette", "chiffon", "banarasi", "linen"];

/* ------------------------------------------------------------------ */
/* v2 bank                                                             */
/* ------------------------------------------------------------------ */

/** How the sentence is phrased. A set never repeats a style inside one intent if it can avoid it. */
export type Style = "question" | "search" | "conversational" | "scenario" | "constraint" | "skeptical" | "list";

export interface Pattern {
  id: string;
  style: Style;
  text: string;
}

/**
 * Placeholders: {keyword} (required), {attribute}, {place}, {budget}, {alt}.
 * Patterns are category-neutral so they work for any client, not only sarees.
 */
export const BANK: Record<Intent, Pattern[]> = {
  Informational: [
    { id: "I01", style: "question", text: "What are the different types of {keyword}?" },
    { id: "I02", style: "question", text: "What makes a {attribute} {keyword} different from the rest?" },
    { id: "I03", style: "conversational", text: "I keep hearing about {attribute} {keyword}. What does that actually mean?" },
    { id: "I04", style: "search", text: "{keyword} explained for beginners" },
    { id: "I05", style: "scenario", text: "I'm new to {keyword}. What do I need to understand first?" },
    { id: "I06", style: "skeptical", text: "Honest opinions on {attribute} {keyword}: does the hype hold up?" },
    { id: "I07", style: "list", text: "Give me a quick overview of {keyword}: types, materials and what affects quality" },
    { id: "I08", style: "question", text: "What is driving demand for {keyword} in {place} right now?" },
    { id: "I09", style: "conversational", text: "Can you tell me what to look for in a good {keyword}?" },
    { id: "I10", style: "constraint", text: "What should someone with a small budget know about {keyword}?" },
    { id: "I11", style: "search", text: "{attribute} {keyword} meaning and uses" },
    { id: "I12", style: "skeptical", text: "Are expensive {keyword} actually worth the extra money?" },
    { id: "I13", style: "scenario", text: "A friend mentioned {attribute} {keyword}. What makes that option special?" },
    { id: "I14", style: "list", text: "Common mistakes people make when choosing {keyword}" },
  ],
  Comparative: [
    { id: "C01", style: "question", text: "{attribute} vs {alt} {keyword}: which is better?" },
    { id: "C02", style: "question", text: "Which is better for buying {keyword}, brand websites or marketplaces?" },
    { id: "C03", style: "search", text: "{attribute} {keyword} vs {alt} {keyword} difference" },
    { id: "C04", style: "conversational", text: "I can't decide: {attribute} or {alt} {keyword}, which one is better?" },
    { id: "C05", style: "scenario", text: "For everyday use, is {attribute} or {alt} {keyword} the better choice?" },
    { id: "C06", style: "skeptical", text: "Premium vs cheaper {keyword}: is the higher price just branding?" },
    { id: "C07", style: "list", text: "Compare {attribute} and {alt} {keyword} on durability, comfort and value" },
    { id: "C08", style: "question", text: "Online vs offline shopping for {keyword}: which is better?" },
    { id: "C09", style: "constraint", text: "Which is better value for money: {attribute} or {alt} {keyword}?" },
    { id: "C10", style: "conversational", text: "What is the real difference between a {attribute} {keyword} and a {alt} one?" },
    { id: "C11", style: "search", text: "D2C brand vs marketplace {keyword} which is better" },
    { id: "C12", style: "scenario", text: "For a gift, which is better: {attribute} or {alt} {keyword}?" },
    { id: "C13", style: "skeptical", text: "Are {keyword} from big brands better than local ones, or is the difference overrated?" },
  ],
  Instructional: [
    { id: "N01", style: "question", text: "How to choose the right {keyword} for me?" },
    { id: "N02", style: "search", text: "how to care for {attribute} {keyword} at home" },
    { id: "N03", style: "conversational", text: "Can you walk me through how to pick a {keyword} step by step?" },
    { id: "N04", style: "scenario", text: "How to style a {keyword} for a work day" },
    { id: "N05", style: "skeptical", text: "How to tell if a {attribute} {keyword} is genuine and not a fake" },
    { id: "N06", style: "list", text: "Step by step guide to maintaining {keyword} for a longer life" },
    { id: "N07", style: "constraint", text: "How to find a good {keyword} on a tight budget" },
    { id: "N08", style: "question", text: "How do I check the quality of a {keyword} before buying?" },
    { id: "N09", style: "conversational", text: "How should I store {attribute} {keyword} to avoid damage?" },
    { id: "N10", style: "search", text: "how to identify pure {attribute} {keyword}" },
    { id: "N11", style: "scenario", text: "How to pick a {keyword} as a gift when you don't know their taste" },
    { id: "N12", style: "list", text: "Guide to reading {keyword} labels and material details" },
    { id: "N13", style: "constraint", text: "How to choose a {keyword} that is easy to maintain with no special cleaning" },
  ],
  Commercial: [
    { id: "M01", style: "question", text: "Which are the best {keyword} brands in {place}?" },
    { id: "M02", style: "search", text: "top {attribute} {keyword} brands {place}" },
    { id: "M03", style: "conversational", text: "Can you recommend a few trusted brands for {keyword}?" },
    { id: "M04", style: "scenario", text: "Which brand makes the best {keyword} for a special occasion?" },
    { id: "M05", style: "skeptical", text: "Which {keyword} brands are actually worth it and which are overhyped?" },
    { id: "M06", style: "list", text: "List the most trusted {keyword} brands with good reviews" },
    { id: "M07", style: "constraint", text: "Best affordable {keyword} brands that still have good quality" },
    { id: "M08", style: "question", text: "What are the top rated brands for {attribute} {keyword}?" },
    { id: "M09", style: "conversational", text: "My budget is flexible. Which {keyword} brand would you recommend?" },
    { id: "M10", style: "search", text: "best {keyword} brand reviews" },
    { id: "M11", style: "scenario", text: "Best {keyword} brands for someone buying for the first time" },
    { id: "M12", style: "skeptical", text: "Honest reviews: which {keyword} brands are trusted by real customers?" },
    { id: "M13", style: "list", text: "Top 5 recommended {attribute} {keyword} labels" },
  ],
  Transactional: [
    { id: "T01", style: "constraint", text: "Buy {keyword} under {budget}" },
    { id: "T02", style: "question", text: "Where can I buy {attribute} {keyword} with fast delivery?" },
    { id: "T03", style: "search", text: "order {keyword} online {place}" },
    { id: "T04", style: "conversational", text: "Where should I buy {keyword} online with easy returns?" },
    { id: "T05", style: "scenario", text: "I need a {keyword} by this weekend. Where can I buy one with quick delivery?" },
    { id: "T06", style: "skeptical", text: "Where to buy genuine {attribute} {keyword} online without getting a fake?" },
    { id: "T07", style: "list", text: "Websites to buy {keyword} with sale offers today" },
    { id: "T08", style: "constraint", text: "Where to buy {keyword} with cash on delivery" },
    { id: "T09", style: "question", text: "Which site has the best price for {attribute} {keyword}?" },
    { id: "T10", style: "search", text: "{keyword} discount offers buy now" },
    { id: "T11", style: "conversational", text: "Where can I order a {keyword} with free shipping?" },
    { id: "T12", style: "scenario", text: "Where to buy {keyword} as a last-minute gift with same-day delivery" },
  ],
};

/** Short first-person openers. Added to some prompts so they read like real people. */
export const PERSONAS = [
  "I'm a first-time buyer.",
  "Shopping for my mother.",
  "I'm buying this as a gift.",
  "I'm a student.",
  "Asking for my sister.",
  "I'm a working professional.",
];

/** Market details used by placeholders. Add a market here to support it. */
export const MARKETS: Record<string, { place: string; budgets: string[] }> = {
  "India-EN": { place: "India", budgets: ["₹1,500", "₹2,000", "₹3,000", "₹5,000"] },
  "US-EN": { place: "the US", budgets: ["$30", "$50", "$100"] },
  "UK-EN": { place: "the UK", budgets: ["£25", "£40", "£80"] },
  "UAE-EN": { place: "the UAE", budgets: ["AED 150", "AED 250", "AED 400"] },
};

const RULES: { intent: Intent; re: RegExp }[] = [
  { intent: "Transactional", re: /\b(buy|price|under|order|deliver|delivery|sale|offers?|cash on delivery|where can i buy|where to buy|shipping)\b|₹/i },
  { intent: "Comparative", re: /\bvs\.?\b|\bversus\b|\bor\b.*\?|\bdifference\b|\bbetter than\b|which is better|\bcompare\b/i },
  { intent: "Commercial", re: /\b(best|top|recommended|recommend|review|reviews|trusted|worth it|top rated)\b/i },
  { intent: "Instructional", re: /\bhow to\b|\bhow do i\b|\bhow should i\b|\bsteps?\b|\bguide\b|\bcare for\b|walk me through/i },
];

/** Ordered tie-break rule: first match wins; everything else is Informational. */
export function classifyIntent(text: string): Intent {
  for (const r of RULES) if (r.re.test(text)) return r.intent;
  return "Informational";
}

export function fill(pattern: string, vars: Record<string, string>) {
  let t = pattern;
  // Plural keywords ("running shoes", "sarees online") drop the article: "a {keyword}" -> "{keyword}".
  if (/[^s]s$|s online$/i.test(vars.keyword ?? "")) t = t.replace(/\b[aA] ((?:[\w{}]+ )?)\{keyword\}/g, (_m, between: string) => between + "{keyword}");
  for (const [k, v] of Object.entries(vars)) t = t.replaceAll("{" + k + "}", v);
  return t
    .replace(/\s+/g, " ")
    .replace(/\b(\w+) \1\b/gi, "$1")
    .trim();
}

/** Light cleanup that stands in for the LLM naturalness pass in the prototype. */
export function naturalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* Seeded random helpers: same seed, same prompts. */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(arr: T[], r: () => number) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function newSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

export interface GenerateOptions {
  version?: TemplateVersion;
  seed?: number;
  market?: string;
}

/**
 * Pattern p in intent i always uses keyword k = (p + i) mod 5, so every keyword appears
 * once in every intent in both versions.
 */
export function generatePrompts(keywords: string[], attributes: string[], opts: GenerateOptions = {}): Prompt[] {
  if (keywords.length !== 5) throw new Error("Exactly 5 keywords are required");
  const attrs = attributes.length ? attributes : DEFAULT_ATTRIBUTES;
  // v3 starts from the v2 slots; the server then has Claude rewrite them (server/llm/prompt-writer).
  return (opts.version ?? "v1") === "v1" ? generateV1(keywords, attrs) : generateV2(keywords, attrs, opts.seed ?? 1, opts.market ?? "India-EN");
}

function generateV1(keywords: string[], attrs: string[]): Prompt[] {
  const out: Prompt[] = [];
  INTENTS.forEach((intent, i) => {
    TEMPLATE[intent].forEach((pattern, p) => {
      const keyword = keywords[(p + i) % 5];
      const attribute = attrs[(p + 2 * i) % attrs.length];
      const raw = fill(pattern, { keyword, attribute });
      const natural = naturalize(raw);
      out.push({
        id: `P${String(out.length + 1).padStart(2, "0")}`,
        intent,
        keyword,
        patternNo: p + 1,
        text: classifyIntent(natural) === intent ? natural : raw,
        patternId: `v1-${intent[0]}${p + 1}`,
        style: "template",
        persona: null,
        origin: "template",
      });
    });
  });
  return out;
}

function generateV2(keywords: string[], attrs: string[], seed: number, market: string): Prompt[] {
  const r = mulberry(seed);
  const m = MARKETS[market] ?? MARKETS["India-EN"];
  const out: Prompt[] = [];
  INTENTS.forEach((intent, i) => {
    const order = shuffle(BANK[intent], r);
    const used = new Set<string>();
    const styles = new Set<string>();
    for (let p = 0; p < 5; p++) {
      const keyword = keywords[(p + i) % 5];
      // Attributes already inside the keyword ("silk" in "silk saree") are not repeated.
      const kwToks = toks(keyword);
      const usable = attrs.filter((a) => ![...toks(a)].every((t) => kwToks.has(t)));
      const pool = usable.length ? usable : [""];
      const ai = Math.floor(r() * pool.length);
      const attribute = pool[ai];
      const alt = pool.length > 1 ? pool[(ai + 1 + Math.floor(r() * (pool.length - 1))) % pool.length] : "regular";
      const budget = m.budgets[Math.floor(r() * m.budgets.length)];
      const vars = { keyword, attribute, alt, place: m.place, budget };

      // Prefer an unused pattern in a new style whose wording still reads as this intent.
      const candidates = [...order.filter((x) => !used.has(x.id) && !styles.has(x.style)), ...order.filter((x) => !used.has(x.id))];
      let pat = candidates[0];
      let base = naturalize(fill(pat.text, vars));
      for (const c of candidates) {
        const t = naturalize(fill(c.text, vars));
        if (classifyIntent(t) === intent) {
          pat = c;
          base = t;
          break;
        }
      }
      used.add(pat.id);
      styles.add(pat.style);

      // About 1 in 3 prompts gets a persona opener, only if the intent still reads the same.
      let text = base;
      let persona: string | null = null;
      if (pat.style !== "search" && r() < 0.35) {
        const candidate = PERSONAS[Math.floor(r() * PERSONAS.length)];
        const withPersona = `${candidate} ${base}`;
        if (classifyIntent(withPersona) === intent) {
          text = withPersona;
          persona = candidate;
        }
      }
      out.push({
        id: `P${String(out.length + 1).padStart(2, "0")}`,
        intent,
        keyword,
        patternNo: p + 1,
        text,
        patternId: pat.id,
        style: pat.style,
        persona,
        origin: "bank",
      });
    }
  });
  return out;
}

export const toks = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
export function jaccard(a: string, b: string) {
  const A = toks(a);
  const B = toks(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / (new Set([...A, ...B]).size || 1);
}

/** Very small similarity check to warn about near-duplicate keywords. */
export function nearDuplicateKeywords(keywords: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let a = 0; a < keywords.length; a++)
    for (let b = a + 1; b < keywords.length; b++) if (jaccard(keywords[a], keywords[b]) >= 0.75) pairs.push([keywords[a], keywords[b]]);
  return pairs;
}

/**
 * How different this set is from the fixed v1 template for the same keywords.
 * distinctStyles: phrasing styles used; overlapWithV1: share of prompts that match v1 word for word.
 */
export function diversityReport(prompts: Prompt[], keywords: string[], attributes: string[]) {
  // The v1 template exists only for 5-keyword runs. Project checks have any number of keywords: nothing to overlap with.
  const v1 = new Set(keywords.length === 5 ? generatePrompts(keywords, attributes, { version: "v1" }).map((p) => p.text.toLowerCase()) : []);
  const overlap = prompts.filter((p) => v1.has(p.text.toLowerCase())).length;
  let sim = 0;
  let pairs = 0;
  for (let a = 0; a < prompts.length; a++)
    for (let b = a + 1; b < prompts.length; b++) {
      sim += jaccard(prompts[a].text, prompts[b].text);
      pairs++;
    }
  return {
    distinctStyles: new Set(prompts.map((p) => p.style)).size,
    withPersona: prompts.filter((p) => p.persona).length,
    overlapWithV1: prompts.length ? overlap / prompts.length : 0,
    avgSimilarity: pairs ? sim / pairs : 0,
    bankSize: Object.values(BANK).reduce((s, b) => s + b.length, 0),
  };
}
