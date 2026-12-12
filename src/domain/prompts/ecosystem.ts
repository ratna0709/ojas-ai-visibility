/**
 * Prompt Intent Ecosystem: 1 keyword -> 25 non-branded prompts (5 per intent).
 *
 * BUILD FORMULA: [Prefix] + [USP] + [Product noun] + [Attribute] + [Suffix].
 * The palette (modifier values for one keyword) is the only input that needs judgement:
 * a free AI call drafts it and the user can edit it. Everything here is rules: the 25 fixed
 * patterns, slot picking, tags and the QA checks (hard rules R1-R10). Same palette + seed
 * gives the same prompts.
 */
import type { Intent, Prompt, ResearchSetup } from "@/domain/types";
import { MARKETS, jaccard, mulberry } from "@/domain/prompts/engine";

export const PALETTE_COLUMNS = [
  { key: "nounVariants", label: "Noun variants", hint: "8–12 sub-types of the keyword, e.g. silk saree" },
  { key: "usp", label: "USP / claim", hint: "benefit or feature claims, e.g. lightweight" },
  { key: "material", label: "Material / Ingredient", hint: "e.g. silk, pure cotton" },
  { key: "style", label: "Style / Type", hint: "styles, weaves, formats, e.g. Banarasi" },
  { key: "colour", label: "Colour / Shade", hint: "e.g. maroon, pastel" },
  { key: "label", label: "Label / claim", hint: "certifications, purity, free-from, e.g. GI-tagged" },
  { key: "audience", label: "Audience", hint: "reads after 'for', e.g. working women" },
  { key: "fit", label: "Fit", hint: "reads after 'for', e.g. a petite frame" },
  { key: "occasion", label: "Occasion", hint: "reads after 'for', e.g. a wedding, Diwali" },
  { key: "location", label: "Location / use", hint: "with its preposition, e.g. from Varanasi, at home" },
  { key: "pack", label: "Packaging / Pack", hint: "e.g. with blouse piece, in a gift box" },
  { key: "price", label: "Price range", hint: "e.g. under ₹3,000" },
  { key: "competitors", label: "Competitors", hint: "used only in CMP-04" },
] as const;

export type PaletteKey = (typeof PALETTE_COLUMNS)[number]["key"];

export interface Palette {
  /** The keyword as entered, singular. */
  core: string;
  /** Verb for how-to prompts: drape, wear, use, cook with … */
  verb: string;
  values: Record<PaletteKey, string[]>;
  /** Who drafted it. */
  source: "ai" | "generic" | "edited";
}

export interface EcoInput {
  keyword: string;
  market: string;
  /** Client brand and its other spellings: never in any prompt. */
  excluded: string[];
  competitors: string[];
  /** Client brand name: allowed only in the CMP-04 "vs" prompt. */
  client?: string;
}

export type PromptType = "Research" | "Buying";
export type IntentBucket = "Category" | "Comparison" | "How-to" | "Best-of" | "Fit" | "Trust" | "Purchase";
export type JourneyStage = "Problem-aware" | "Solution-aware" | "Vendor-aware" | "Decision";

export interface EcoTags {
  type: PromptType;
  bucket: IntentBucket;
  stage: JourneyStage;
}

export interface EcoQa {
  words: number;
  brandFree: boolean;
  competitorRule: boolean;
  unique: boolean;
  keywordPresent: boolean;
  /** Informational, Comparative and Instructional prompts must be questions. */
  form: boolean;
}

// ---------- market localisation (R8) ----------

const LOCAL: Record<string, { country: string; season: string; payment: string }> = {
  "India-EN": { country: "India", season: "summer", payment: "with cash on delivery" },
  "US-EN": { country: "the US", season: "summer", payment: "with free returns" },
  "UK-EN": { country: "the UK", season: "summer", payment: "with free returns" },
  "UAE-EN": { country: "the UAE", season: "summer", payment: "with cash on delivery" },
};
const local = (market: string) => LOCAL[market] ?? LOCAL["India-EN"];

// ---------- small English helpers ----------

const lc = (s: string) => s.trim();
export const article = (next: string) => (/^(?:[aeio]|u(?![ns]i|ro|sa|se))/i.test(next.trim()) && !/^one\b/i.test(next.trim()) ? "an" : "a");
const withA = (phrase: string) => `${article(phrase)} ${phrase}`;

/** Plural of a noun phrase (last word only). */
export function plural(phrase: string) {
  const p = phrase.trim();
  if (/s$/i.test(p) && !/ss$/i.test(p)) return p;
  if (/(ch|sh|ss|x|z)$/i.test(p)) return p + "es";
  if (/[^aeiou]y$/i.test(p)) return p.slice(0, -1) + "ies";
  return p + "s";
}

/** Singular of a noun phrase (last word only): shoes -> shoe, dresses -> dress, berries -> berry. */
export function singular(phrase: string) {
  const p = phrase.trim();
  if (/ies$/i.test(p)) return p.slice(0, -3) + "y";
  if (/(ch|sh|ss|x|z)es$/i.test(p)) return p.slice(0, -2);
  if (/s$/i.test(p) && !/(ss|us|is)$/i.test(p)) return p.slice(0, -1);
  return p;
}

const PREP = /^(in|at|on|from|for|with|under|above|below|between|near|during|inside|outside|across)\b/i;
/** Location values carry their own preposition; a bare place gets "in". */
const loc = (v: string) => (PREP.test(v.trim()) ? v.trim() : `in ${v.trim()}`);
/** Values read after "for": drop a leading "for". */
const forObj = (v: string) => v.trim().replace(/^for\s+/i, "");
const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = (s: string) =>
  capFirst(
    s
      .replace(/\s+/g, " ")
      .replace(/\s+([,?])/g, "$1")
      .replace(/\b(\w+) \1\b/gi, "$1")
      .trim(),
  );

// ---------- slot picking ----------

/** R5: if a column is empty or does not fit, use the nearest sensible one. */
const FALLBACK: Record<PaletteKey, PaletteKey[]> = {
  nounVariants: [],
  usp: ["style", "label", "material"],
  material: ["usp", "style"],
  style: ["usp", "material"],
  colour: ["style", "usp"],
  label: ["usp", "material"],
  audience: ["fit", "occasion"],
  fit: ["audience", "occasion"],
  occasion: ["location", "audience"],
  location: ["occasion"],
  pack: ["price", "usp"],
  price: ["pack"],
  competitors: [],
};

/** R7: no palette value more than 3 times. */
export const MAX_VALUE_USES = 3;

class Picker {
  private used = new Map<string, number>();
  constructor(
    private palette: Palette,
    private r: () => number,
  ) {}
  /** Least-used value (random among ties) not in `avoid` and not clashing with words already in the prompt. */
  pick(col: PaletteKey, avoid: string[] = []): string {
    for (const c of [col, ...FALLBACK[col]]) {
      const vals = (this.palette.values[c] ?? []).map(lc).filter(Boolean);
      const ok = vals.filter((v) => (this.used.get(v.toLowerCase()) ?? 0) < MAX_VALUE_USES && !avoid.some((a) => a.toLowerCase() === v.toLowerCase()));
      if (!ok.length) continue;
      const min = Math.min(...ok.map((v) => this.used.get(v.toLowerCase()) ?? 0));
      const best = ok.filter((v) => (this.used.get(v.toLowerCase()) ?? 0) === min);
      const v = best[Math.floor(this.r() * best.length)];
      this.used.set(v.toLowerCase(), (this.used.get(v.toLowerCase()) ?? 0) + 1);
      return v;
    }
    return "";
  }
  /** A noun variant that does not repeat the descriptor (no "Banarasi Banarasi saree"). */
  variant(avoid: string[] = []): string {
    const all = (this.palette.values.nounVariants ?? []).map(lc).filter(Boolean);
    const clash = all.filter((v) => avoid.some((a) => overlaps(a, v)));
    return singular(this.pick("nounVariants", clash.length < all.length ? clash : []) || this.palette.core);
  }
}

const STOP = new Set(["a", "an", "the", "for", "in", "on", "with", "and", "of", "to", "at", "from"]);
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}₹$£-]+/u).filter((w) => w && !STOP.has(w));
/** Two values share a content word (ignores the core noun, which every variant contains). */
function overlaps(a: string, b: string) {
  if (!a || !b) return false;
  const wa = new Set(words(a));
  return words(b).some((w) => wa.has(w) && !CORE_WORDS.has(w));
}
let CORE_WORDS = new Set<string>();

const firstNumber = (s: string) => Number((s.replace(/,/g, "").match(/\d+(\.\d+)?/) ?? ["0"])[0]);

// ---------- the 25 fixed patterns ----------

interface Built {
  prefix: string;
  usp: string;
  noun: string;
  attribute: string;
  suffix: string;
  text: string;
}

interface Ctx {
  p: Picker;
  pal: Palette;
  core: string;
  cores: string;
  input: EcoInput;
  L: (typeof LOCAL)[string];
  r: () => number;
}

interface Pattern {
  id: string;
  intent: Intent;
  tags: EcoTags;
  build(c: Ctx): Built;
}

const R = (bucket: IntentBucket, stage: JourneyStage): EcoTags => ({ type: "Research", bucket, stage });
const B = (bucket: IntentBucket, stage: JourneyStage): EcoTags => ({ type: "Buying", bucket, stage });
const make = (prefix: string, usp: string, noun: string, attribute: string, suffix: string, text: string): Built => ({ prefix, usp, noun, attribute, suffix, text: tidy(text) });

export const PATTERNS: Pattern[] = [
  // Informational
  { id: "INF-01", intent: "Informational", tags: R("Category", "Problem-aware"), build: ({ p }) => {
    const usp = p.pick("style"); const noun = p.variant([usp]); const attr = loc(p.pick("location"));
    return make("What is a", usp, noun, attr, "and how is it made?", `What is ${withA(usp)} ${noun} ${attr} and how is it made?`);
  } },
  { id: "INF-02", intent: "Informational", tags: R("Category", "Problem-aware"), build: ({ p, cores, L }) => {
    const usp = p.pick("material"); const attr = forObj(p.pick("occasion"));
    return make("Why are", usp, cores, `preferred for ${attr}`, `in ${L.country}?`, `Why are ${usp} ${cores} preferred for ${attr} in ${L.country}?`);
  } },
  { id: "INF-03", intent: "Informational", tags: R("Category", "Problem-aware"), build: ({ p, cores }) => {
    const usp = p.pick("usp"); const attr = loc(p.pick("location"));
    return make("What are the different types of", usp, cores, attr, "and how do they differ?", `What are the different types of ${usp} ${cores} ${attr} and how do they differ?`);
  } },
  { id: "INF-04", intent: "Informational", tags: R("Category", "Problem-aware"), build: ({ p, core, L }) => {
    const usp = p.pick("material"); const attr = forObj(p.pick("occasion"));
    return make("Is a", usp, core, `suitable for ${attr}`, `in ${L.season}?`, `Is ${withA(usp)} ${core} suitable for ${attr} in ${L.season}?`);
  } },
  { id: "INF-05", intent: "Informational", tags: R("Category", "Problem-aware"), build: ({ p }) => {
    const usp = p.pick("label"); const noun = p.variant([usp]); const attr = loc(p.pick("location"));
    return make("What makes a", usp, noun, attr, "authentic?", `What makes ${withA(usp)} ${noun} ${attr} authentic?`);
  } },
  // Comparative
  { id: "CMP-01", intent: "Comparative", tags: R("Comparison", "Solution-aware"), build: ({ p, core, L }) => {
    const a = p.pick("material"); const b = p.pick("material", [a]); const attr = forObj(p.pick("occasion"));
    return make("Which is better", `${a} or ${b}`, core, `for ${attr}`, `in ${L.country}?`, `${a} or ${b} ${core} – which is better for ${attr} in ${L.country}?`);
  } },
  { id: "CMP-02", intent: "Comparative", tags: R("Comparison", "Solution-aware"), build: ({ p, cores }) => {
    const a = p.pick("style"); const b = p.pick("style", [a]); const attr = forObj(p.pick("occasion"));
    return make("What is the difference between", `${a} and ${b}`, cores, `for ${attr}`, "when buying", `What is the difference between ${a} and ${b} ${cores} when buying for ${attr}?`);
  } },
  { id: "CMP-03", intent: "Comparative", tags: R("Comparison", "Solution-aware"), build: ({ p, core }) => {
    const a = p.pick("usp"); const noun = p.variant([a]); const attr = forObj(p.pick("audience"));
    return make("Should I choose", `${a} or ${noun}`, noun, attr, "– which is better value?", `Should I choose ${withA(a + " " + core)} or ${withA(noun)} for ${attr} – which is better value?`);
  } },
  { id: "CMP-04", intent: "Comparative", tags: B("Comparison", "Vendor-aware"), build: ({ p, input, pal }) => {
    const usp = p.pick("usp"); const noun = plural(p.variant([usp]));
    const comps = (input.competitors.length ? input.competitors : pal.values.competitors).map(lc).filter(Boolean);
    const [a, b] = comps;
    const me = input.client?.trim();
    const vs = me && a ? `${me} vs ${a}` : a && b ? `${a} vs ${b}` : a ? `${a} vs other brands` : "";
    const text = vs ? `${vs} ${noun} – which offers better ${usp} quality for the price?` : `Which brands of ${noun} offer better ${usp} quality for the price?`;
    return make("Which offers better", usp, noun, vs, "for the price?", text);
  } },
  { id: "CMP-05", intent: "Comparative", tags: B("Comparison", "Vendor-aware"), build: ({ p, cores }) => {
    const x = p.pick("price"); const y = p.pick("price", [x]);
    const [lo, hi] = firstNumber(x) <= firstNumber(y) ? [x, y] : [y, x];
    const aspect = p.pick("material");
    return make("How do … compare with …", `${lo} vs ${hi}`, cores, `${aspect} quality`, "– is the extra cost worth it?", `How do ${cores} ${lo} compare with ${cores} ${hi} in ${aspect} quality – is the extra cost worth it?`);
  } },
  // Instructional
  { id: "INS-01", intent: "Instructional", tags: R("How-to", "Problem-aware"), build: ({ p, core, pal }) => {
    const usp = p.pick("style"); const attr = forObj(p.pick("occasion"));
    return make(`How to ${pal.verb}`, usp, core, `for ${attr}`, "step by step?", `How to ${pal.verb} ${withA(usp)} ${core} for ${attr}, step by step?`);
  } },
  { id: "INS-02", intent: "Instructional", tags: R("How-to", "Problem-aware"), build: ({ p, core }) => {
    const usp = p.pick("colour"); const attr = forObj(p.pick("fit")); const occ = forObj(p.pick("occasion"));
    return make("How do I choose the right", usp, core, attr, `for ${occ}?`, `How do I choose the right ${usp} ${core} for ${attr} for ${occ}?`);
  } },
  { id: "INS-03", intent: "Instructional", tags: R("How-to", "Problem-aware"), build: ({ p, core }) => {
    const usp = p.pick("label"); const attr = p.pick("material", [usp]);
    return make("How can I identify", usp, core, attr, "before buying online?", `How can I identify ${withA(usp)} ${attr} ${core} before buying online?`);
  } },
  { id: "INS-04", intent: "Instructional", tags: R("How-to", "Problem-aware"), build: ({ p, core }) => {
    const usp = p.pick("material"); const attr = loc(p.pick("location"));
    return make("How to care for", usp, core, attr, "without damaging it?", `How to care for ${withA(usp)} ${core} ${attr} without damaging it?`);
  } },
  { id: "INS-05", intent: "Instructional", tags: R("How-to", "Problem-aware"), build: ({ p, core, pal }) => {
    const usp = p.pick("usp"); const attr = forObj(p.pick("fit"));
    return make(`What are some tips to ${pal.verb}`, usp, core, `for ${attr}`, "?", `What are some tips to ${pal.verb} ${withA(usp)} ${core} for ${attr}?`);
  } },
  // Commercial
  { id: "CML-01", intent: "Commercial", tags: R("Best-of", "Solution-aware"), build: ({ p, cores, L }) => {
    const usp = p.pick("usp"); const aud = forObj(p.pick("audience"));
    return make("Best", usp, cores, `for ${aud}`, `in ${L.season}`, `Best ${usp} ${cores} for ${aud} in ${L.season}`);
  } },
  { id: "CML-02", intent: "Commercial", tags: R("Fit", "Solution-aware"), build: ({ p, core }) => {
    const usp = p.pick("material"); const attr = forObj(p.pick("fit"));
    return make("Which … is best for", usp, core, attr, "for daily use?", `Which ${usp} ${core} is best for ${attr} for daily use?`);
  } },
  { id: "CML-03", intent: "Commercial", tags: R("Best-of", "Solution-aware"), build: ({ p, core }) => {
    const usp = p.pick("usp"); const attr = loc(p.pick("location"));
    return make("Top 10", usp, core, `brands ${attr}`, "for authentic quality", `Top 10 ${usp} ${core} brands ${attr} for authentic quality`);
  } },
  { id: "CML-04", intent: "Commercial", tags: R("Best-of", "Solution-aware"), build: ({ p, cores }) => {
    const usp = p.pick("material"); const price = p.pick("price"); const occ = forObj(p.pick("occasion"));
    return make("Best", usp, cores, price, `for ${occ}`, `Best ${usp} ${cores} ${price} for ${occ}`);
  } },
  { id: "CML-05", intent: "Commercial", tags: R("Fit", "Solution-aware"), build: ({ p, cores }) => {
    const usp = p.pick("colour"); const occ = forObj(p.pick("occasion"));
    return make("Can you recommend", usp, cores, `for ${occ}`, "this year?", `Can you recommend trending ${usp} ${cores} for ${occ} this year?`);
  } },
  // Transactional
  { id: "TRN-01", intent: "Transactional", tags: B("Purchase", "Decision"), build: ({ p, cores, L }) => {
    const usp = p.pick("material"); const pack = p.pick("pack");
    return make("Buy", usp, cores, pack, `online ${L.payment}`, `Buy ${usp} ${cores} ${pack} online ${L.payment}`);
  } },
  { id: "TRN-02", intent: "Transactional", tags: B("Trust", "Decision"), build: ({ p, L }) => {
    const usp = p.pick("label"); const noun = plural(p.variant([usp]));
    return make("Where can I buy", usp, noun, "online", `in ${L.country}?`, `Where can I buy ${usp} ${noun} online in ${L.country}?`);
  } },
  { id: "TRN-03", intent: "Transactional", tags: B("Purchase", "Decision"), build: ({ p, L }) => {
    const usp = p.pick("style"); const noun = p.variant([usp]); const aud = forObj(p.pick("audience"));
    return make("What is the price of", usp, noun, `for ${aud}`, `in ${L.country}?`, `What is the price of ${withA(usp)} ${noun} for ${aud} in ${L.country}?`);
  } },
  { id: "TRN-04", intent: "Transactional", tags: B("Purchase", "Decision"), build: ({ p, cores }) => {
    const usp = p.pick("usp"); const occ = forObj(p.pick("occasion"));
    return make("Shop", usp, cores, `for ${occ}`, "with free delivery", `Shop ${usp} ${cores} for ${occ} with free delivery`);
  } },
  { id: "TRN-05", intent: "Transactional", tags: B("Purchase", "Decision"), build: ({ p }) => {
    const usp = p.pick("usp"); const noun = p.variant([usp]); const pack = p.pick("pack");
    return make("Order", usp, noun, pack, "online with fast delivery", `Order ${withA(usp)} ${noun} ${pack} online with fast delivery`);
  } },
];


/** What each pattern asks, in plain words. Shown in the table and given to the AI writer. */
export const PATTERN_GUIDE: Record<string, string> = {
  "INF-01": "What the product is: its main types or what makes it what it is",
  "INF-02": "Why people in this market choose it for a real use or occasion",
  "INF-03": "The different kinds of it and how they differ",
  "INF-04": "Whether it suits a real situation (season, weather, occasion)",
  "INF-05": "How to tell a genuine or good-quality one from a poor one",
  "CMP-01": "Two real materials, types or options of it compared for one use",
  "CMP-02": "The difference between two real styles or variants of it",
  "CMP-03": "Which option is better value for a specific buyer",
  "CMP-04": "Two named competitor brands compared for this product",
  "CMP-05": "Cheaper vs pricier versions: is the extra cost worth it",
  "INS-01": "How to wear, use or set it up, step by step",
  "INS-02": "How to choose the right one for a person, body type or need",
  "INS-03": "How to check quality or authenticity before buying online",
  "INS-04": "How to wash, store or care for it",
  "INS-05": "Practical tips to get more out of it or style it",
  "CML-01": "Best options for a specific buyer group",
  "CML-02": "Which type is best for a specific need or daily use",
  "CML-03": "Top brands for it in this market (no brand named in the prompt)",
  "CML-04": "Best options within a realistic budget for an occasion",
  "CML-05": "Recommendations for what is trending this year",
  "TRN-01": "Buy it online with a local payment or delivery need",
  "TRN-02": "Where to buy a genuine one online in this country",
  "TRN-03": "What it costs for a specific type or buyer",
  "TRN-04": "Shop it for an occasion with a delivery or offer condition",
  "TRN-05": "Order it online with a fast delivery or return need",
};

export const TAGS_BY_PATTERN: Record<string, EcoTags> = Object.fromEntries(PATTERNS.map((p) => [p.id, p.tags]));

// ---------- generation ----------

export interface EcoPrompt extends Prompt {
  tags: EcoTags;
  build: string[];
  qa: EcoQa;
}

export function generateEcosystem(input: EcoInput, palette: Palette, seed = 1): EcoPrompt[] {
  const core = singular(palette.core.trim() || input.keyword.trim());
  CORE_WORDS = new Set(words(core));
  const ctx: Ctx = { p: new Picker(palette, mulberry(seed)), pal: { ...palette, verb: palette.verb?.trim() || "use" }, core, cores: plural(core), input, L: local(input.market), r: mulberry(seed + 1) };
  const rows = PATTERNS.map((pat, i) => {
    const b = pat.build(ctx);
    return {
      id: `eco-${pat.id}`,
      intent: pat.intent,
      keyword: input.keyword,
      patternNo: i + 1,
      patternId: pat.id,
      text: b.text,
      origin: "template" as const,
      searchVolume: "NEW",
      tags: pat.tags,
      build: [b.prefix, b.usp, b.noun, b.attribute, b.suffix],
      qa: undefined as unknown as EcoQa,
    };
  });
  return checkRows(rows, input, palette) as EcoPrompt[];
}

// ---------- QA (R2, R3, R6, R7) ----------

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}₹$£ ]+/gu, " ").replace(/\s+/g, " ").trim();
const hasName = (text: string, name: string) => !!name.trim() && new RegExp(`(^|[^\\p{L}\\p{N}])${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(text);
export const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
export const NEAR_DUPLICATE = 0.8;

type Row = Prompt & { tags?: EcoTags; qa?: EcoQa };

/** QA for each row; works on edited prompts too. */
export function checkRows<T extends Row>(rows: T[], input: EcoInput, palette?: Palette): T[] {
  const nouns = [input.keyword, palette?.core ?? "", ...(palette?.values.nounVariants ?? [])].filter(Boolean);
  const stems = new Set(nouns.flatMap((n) => words(n)).flatMap((w) => [w, plural(w)]));
  const comps = [...input.competitors, ...(palette?.values.competitors ?? [])];
  return rows.map((row, i) => {
    const text = row.text;
    const others = rows.filter((_, j) => j !== i).map((o) => norm(o.text));
    const n = norm(text);
    const qa: EcoQa = {
      words: wordCount(text),
      brandFree: (row.patternId === "CMP-04" && !!input.client) || !input.excluded.some((b) => hasName(text, b) || hasName(text.replace(/\s+/g, ""), b.replace(/\s+/g, ""))),
      competitorRule: row.patternId === "CMP-04" || !comps.some((c) => hasName(text, c)),
      unique: !others.some((o) => o === n || jaccard(o, n) >= NEAR_DUPLICATE),
      keywordPresent: words(text).some((w) => stems.has(w)),
      form: !["Informational", "Comparative", "Instructional"].includes(row.intent) || text.trim().endsWith("?"),
    };
    return { ...row, qa };
  });
}


export const qaPass = (q: EcoQa) => q.words >= 6 && q.words <= 22 && q.brandFree && q.competitorRule && q.unique && q.keywordPresent && q.form;

export interface EcoStatus {
  ready: boolean;
  perIntent: Record<string, number>;
  failing: number;
  variantsUsed: number;
  overUsed: string[];
  issues: string[];
}

/** Sheet status: READY only when every row passes and the set rules hold (R1, R7). */
export function ecoStatus(rows: EcoPrompt[], palette: Palette): EcoStatus {
  const perIntent: Record<string, number> = {};
  for (const r of rows) perIntent[r.intent] = (perIntent[r.intent] ?? 0) + 1;
  const failing = rows.filter((r) => !qaPass(r.qa)).length;
  const ruleBuilt = rows.every((r) => r.origin !== "llm");
  const variants = (palette.values.nounVariants ?? []).filter((v) => rows.some((r) => r.text.toLowerCase().includes(v.toLowerCase())));
  const counts = new Map<string, number>();
  for (const col of PALETTE_COLUMNS) {
    if (col.key === "competitors" || col.key === "nounVariants") continue;
    for (const v of palette.values[col.key] ?? []) {
      const c = rows.filter((r) => r.build.some((b) => b.toLowerCase().split(/ (?:or|and|vs) /).includes(v.toLowerCase()) || b.toLowerCase() === v.toLowerCase())).length;
      if (c) counts.set(v, c);
    }
  }
  const overUsed = [...counts].filter(([, c]) => c > MAX_VALUE_USES).map(([v]) => v);
  const issues: string[] = [];
  if (rows.length !== 25) issues.push(`${rows.length} prompts, need 25`);
  for (const [k, c] of Object.entries(perIntent)) if (c !== 5) issues.push(`${k}: ${c}, need 5`);
  if (failing) issues.push(`${failing} prompt${failing > 1 ? "s" : ""} fail QA`);
  if (ruleBuilt && variants.length < 4) issues.push(`${variants.length} noun variants used, need 4`);
  if (ruleBuilt && overUsed.length) issues.push(`Used more than ${MAX_VALUE_USES} times: ${overUsed.join(", ")}`);
  if (ruleBuilt && palette.source === "generic") issues.push("No free AI was available, so a generic word list was used. Edit the palette for this keyword, or try again when the AI quota resets");
  return { ready: !issues.length, perIntent, failing, variantsUsed: variants.length, overUsed, issues };
}

// ---------- palettes ----------

export const emptyValues = (): Record<PaletteKey, string[]> => Object.fromEntries(PALETTE_COLUMNS.map((c) => [c.key, []])) as unknown as Record<PaletteKey, string[]>;

/** Clean a palette from AI or a form: trims, de-duplicates, caps at 12, removes brand names (R2). */
export function cleanPalette(raw: { core?: unknown; verb?: unknown; values?: Partial<Record<string, unknown>> }, input: EcoInput, source: Palette["source"]): Palette {
  const values = emptyValues();
  const banned = [...input.excluded];
  const comps = [...input.competitors];
  for (const col of PALETTE_COLUMNS) {
    const list = Array.isArray(raw.values?.[col.key]) ? (raw.values![col.key] as unknown[]) : [];
    const seen = new Set<string>();
    values[col.key] = list
      .map((v) => String(v ?? "").replace(/\s+/g, " ").trim())
      .filter((v) => v && v.length <= 60)
      .filter((v) => !banned.some((b) => hasName(v, b)))
      .filter((v) => col.key === "competitors" || !comps.some((c) => hasName(v, c)))
      .filter((v) => (seen.has(v.toLowerCase()) ? false : (seen.add(v.toLowerCase()), true)))
      .slice(0, 12);
  }
  if (comps.length) values.competitors = [...new Set([...comps, ...values.competitors])].slice(0, 6);
  return { core: String(raw.core ?? input.keyword).trim() || input.keyword, verb: String(raw.verb ?? "use").trim() || "use", values, source };
}

/** Generic palette when no free AI key is set: works for any product, edit it for better prompts. */
export function genericPalette(input: EcoInput): Palette {
  const k = input.keyword.trim();
  const m = MARKETS[input.market] ?? MARKETS["India-EN"];
  const L = local(input.market);
  const budgets = m.budgets;
  return cleanPalette(
    {
      core: k,
      verb: "use",
      values: {
        // Neutral words that fit almost any product, so no odd pairs like "stainless steel saree".
        nounVariants: [`premium ${k}`, `budget ${k}`, `handmade ${k}`, `classic ${k}`, `everyday ${k}`, `new ${k}`],
        usp: ["good quality", "durable", "lightweight", "comfortable", "value for money", "long-lasting"],
        material: ["premium", "affordable", "handmade", "high-quality", "everyday", "classic"],
        style: ["modern", "traditional", "simple", "designer", "classic", "trendy"],
        colour: ["black", "white", "red", "blue", "pastel", "bright"],
        label: ["genuine", "original", "good quality", "well-reviewed", "certified", "authentic"],
        audience: ["beginners", "women", "men", "students", "working professionals", "gifting"],
        fit: ["everyday use", "beginners", "regular use", "first-time buyers", "long hours", "travel"],
        occasion: ["daily use", "gifting", "the festive season", "office wear", "weddings", "special occasions"],
        location: [`in ${L.country}`, "at home", "at work", "in summer", "in winter", "in cities"],
        pack: ["in a gift box", "with a warranty", "in a combo pack", "with easy returns", "in a set of two"],
        price: budgets.map((b) => `under ${b}`),
        competitors: input.competitors,
      },
    },
    input,
    "generic",
  );
}

/** Ecosystem input from a setup: the client brand (all spellings) is excluded, competitors feed CMP-04. */
export function ecoInput(setup: ResearchSetup): EcoInput {
  const client = setup.brands.filter((b) => b.role === "client");
  return {
    keyword: setup.keywords[0].trim(),
    market: setup.market,
    excluded: client.flatMap((b) => [b.name, ...(b.aliases ?? []), b.name.replace(/\s+/g, ""), ...(b.domain ? [b.domain.replace(/^www\./, "").split(".")[0]] : [])]).filter(Boolean),
    competitors: setup.brands.filter((b) => b.role !== "client").map((b) => b.name),
    client: client[0]?.name,
  };
}


/**
 * Fresh wording for a new check, without losing accuracy: the 25 pattern slots (intent, tags,
 * structure) stay fixed so checks compare like with like, while the palette values change.
 * Tries several seeds, keeps only sets that pass every QA rule, and returns the one least
 * similar to the previous check's prompts (mean best-match Jaccard).
 */
export function freshEcosystem(input: EcoInput, palette: Palette, seed: number, previous: string[] = [], tries = 12) {
  let best: { rows: EcoPrompt[]; seed: number; overlap: number; ready: boolean } | null = null;
  for (let i = 0; i < tries; i++) {
    const s = seed + i * 7919;
    const rows = generateEcosystem(input, palette, s);
    const ready = ecoStatus(rows, palette).ready;
    const overlap = previous.length ? rows.reduce((sum, r) => sum + Math.max(...previous.map((p) => jaccard(p, r.text))), 0) / rows.length : 0;
    const better = !best || (ready && !best.ready) || (ready === best.ready && overlap < best.overlap);
    if (better) best = { rows, seed: s, overlap, ready };
  }
  return { ...best!, rows: best!.rows.map((r) => ({ ...r, slotId: r.patternId })) };
}
