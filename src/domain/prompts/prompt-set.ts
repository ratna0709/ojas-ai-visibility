/**
 * Project prompt sets: up to 100 prompts grouped by topic.
 *
 * A project fixes the *meaning* of each prompt as a slot: topic + keyword + intent, with a
 * stable id. Each check fills every slot with fresh wording (new seed, and a different
 * pattern from the slot's previous check where possible). Trends therefore compare the same
 * questions over time, while no single phrasing ever decides the result.
 */
import type { CustomPrompt } from "@/domain/projects/types";
import { INTENTS, type Brand, type Intent, type Prompt } from "@/domain/types";
import { BANK, classifyIntent, fill, MARKETS, mulberry, naturalize, PERSONAS, shuffle, toks } from "./engine";

export const MAX_PROMPTS = 100;
export const MAX_KEYWORDS_PER_TOPIC = 5;

export interface Topic {
  name: string;
  keywords: string[];
  /** Intents to ask for this topic; default all five. */
  intents?: Intent[];
}

export interface Slot {
  id: string;
  topic: string;
  keyword: string;
  intent: Intent;
}

/** Short, unique code per intent for slot ids (never derive it from the name: two intents start "Com"). */
const INTENT_CODE: Record<Intent, string> = {
  Informational: "info",
  Comparative: "comp",
  Instructional: "howto",
  Commercial: "best",
  Transactional: "buy",
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "topic";

/** The fixed questions of a project. Throws if the set would exceed MAX_PROMPTS. */
export function slotsFor(topics: Topic[]): Slot[] {
  const seen = new Set<string>();
  const slots: Slot[] = [];
  for (const t of topics) {
    const kws = [...new Set(t.keywords.map((k) => k.trim()).filter(Boolean))];
    if (!t.name.trim()) throw new Error("Every topic needs a name");
    if (!kws.length) throw new Error(`Topic "${t.name}" needs at least one keyword`);
    if (kws.length > MAX_KEYWORDS_PER_TOPIC) throw new Error(`Topic "${t.name}" has more than ${MAX_KEYWORDS_PER_TOPIC} keywords`);
    let base = slug(t.name);
    while (seen.has(base)) base += "x";
    seen.add(base);
    for (const intent of t.intents?.length ? t.intents : INTENTS)
      kws.forEach((keyword, k) => slots.push({ id: `${base}.${INTENT_CODE[intent]}.${k + 1}`, topic: t.name, keyword, intent }));
  }
  if (slots.length > MAX_PROMPTS) throw new Error(`This set has ${slots.length} prompts; the limit is ${MAX_PROMPTS}. Remove keywords, topics or intents.`);
  return slots;
}

export interface FillOptions {
  seed: number;
  market?: string;
  attributes?: string[];
  /** slotId -> pattern used last check, avoided this time so wording rotates. */
  previous?: Record<string, string>;
}

/** Fresh wording for every slot. Same seed, same text (reproducible); new seed, new text. */
export function fillSlots(slots: Slot[], opts: FillOptions): Prompt[] {
  const r = mulberry(opts.seed);
  const m = MARKETS[opts.market ?? ""] ?? MARKETS["India-EN"];
  // No attributes given: use only patterns that don't need one. Never borrow another
  // category's attributes (the demo's fabric words made "silk trail shoes").
  const noAttrs = !opts.attributes?.some((a) => a.trim());
  const attrs = noAttrs ? [""] : opts.attributes!.map((a) => a.trim()).filter(Boolean);
  const bank = (intent: Intent) => (noAttrs ? BANK[intent].filter((p) => !/\{(attribute|alt)\}/.test(p.text)) : BANK[intent]);
  const prev = opts.previous ?? {};
  // Within one topic and intent, try not to repeat a pattern or a phrasing style.
  const used = new Map<string, Set<string>>();
  const styles = new Map<string, Set<string>>();

  return slots.map((slot, i) => {
    const group = `${slot.topic}|${slot.intent}`;
    const u = used.get(group) ?? new Set<string>();
    const st = styles.get(group) ?? new Set<string>();
    used.set(group, u);
    styles.set(group, st);

    const kwToks = toks(slot.keyword);
    const usable = attrs.filter((a) => ![...toks(a)].every((t) => kwToks.has(t)));
    const pool = usable.length ? usable : [""];
    const ai = Math.floor(r() * pool.length);
    const vars = {
      keyword: slot.keyword,
      attribute: pool[ai],
      alt: pool.length > 1 ? pool[(ai + 1 + Math.floor(r() * (pool.length - 1))) % pool.length] : "regular",
      place: m.place,
      budget: m.budgets[Math.floor(r() * m.budgets.length)],
    };

    const order = shuffle(bank(slot.intent), r);
    const fresh = (x: { id: string }) => x.id !== prev[slot.id];
    const candidates = [
      ...order.filter((x) => fresh(x) && !u.has(x.id) && !st.has(x.style)),
      ...order.filter((x) => fresh(x) && !u.has(x.id)),
      ...order.filter(fresh),
      ...order,
    ];
    let pat = candidates[0];
    let text = naturalize(fill(pat.text, vars));
    for (const c of candidates) {
      const t = naturalize(fill(c.text, vars));
      if (classifyIntent(t) === slot.intent) {
        pat = c;
        text = t;
        break;
      }
    }
    u.add(pat.id);
    st.add(pat.style);

    let persona: string | null = null;
    if (pat.style !== "search" && r() < 0.35) {
      const p = PERSONAS[Math.floor(r() * PERSONAS.length)];
      if (classifyIntent(`${p} ${text}`) === slot.intent) {
        text = `${p} ${text}`;
        persona = p;
      }
    }
    return {
      id: `P${String(i + 1).padStart(3, "0")}`,
      slotId: slot.id,
      topic: slot.topic,
      intent: slot.intent,
      keyword: slot.keyword,
      patternNo: 0,
      text,
      patternId: pat.id,
      style: pat.style,
      persona,
      origin: "bank" as const,
    };
  });
}

/** slotId -> patternId of a filled set, to pass as `previous` to the next check. */
export const patternsOf = (prompts: Prompt[]) => Object.fromEntries(prompts.filter((p) => p.slotId && p.patternId).map((p) => [p.slotId!, p.patternId!]));

/* ------------------------------------------------------------------ */
/* Own prompts                                                         */
/* ------------------------------------------------------------------ */

export const CUSTOM_TOPIC = "Own prompts";
export const CUSTOM_MIN = 8;
export const CUSTOM_MAX = 300;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when the text names a tracked brand (name or alias), as a whole word. */
export function namesBrand(text: string, brands: Brand[]) {
  const names = brands.flatMap((b) => [b.name, ...b.aliases]).filter((n) => n && n.trim().length > 1);
  return names.some((n) => new RegExp(`\\b${esc(n.trim())}\\b`, "i").test(text));
}

/** Own prompts as run prompts: exact text, detected intent and keyword, branded flag. */
export function customToPrompts(custom: CustomPrompt[], topics: Topic[], brands: Brand[]): Prompt[] {
  const keywords = topics.flatMap((t) => t.keywords.map((k) => ({ k: k.trim(), topic: t.name }))).filter((x) => x.k);
  return custom.map((c) => {
    const text = c.text.trim().replace(/\s+/g, " ");
    const lower = text.toLowerCase();
    const kw = [...keywords].sort((a, b) => b.k.length - a.k.length).find((x) => lower.includes(x.k.toLowerCase()));
    return {
      id: "",
      slotId: `own.${c.id}`,
      topic: c.topic?.trim() || kw?.topic || CUSTOM_TOPIC,
      intent: c.intent ?? classifyIntent(text),
      keyword: kw?.k ?? "",
      patternNo: 0,
      text,
      patternId: "custom",
      style: "custom",
      persona: null,
      origin: "custom" as const,
      source: c.source?.trim() || undefined,
      branded: namesBrand(text, brands),
    };
  });
}

/** Problems with a list of own prompts, in plain words; empty when fine. */
export function checkCustom(custom: CustomPrompt[], slotCount: number): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  custom.forEach((c, i) => {
    const t = c.text.trim();
    const label = `Own prompt ${i + 1}`;
    if (t.length < CUSTOM_MIN) issues.push(`${label} is too short.`);
    if (t.length > CUSTOM_MAX) issues.push(`${label} is longer than ${CUSTOM_MAX} characters.`);
    const key = t.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) issues.push(`${label} repeats an earlier prompt.`);
    seen.add(key);
  });
  if (slotCount + custom.length > MAX_PROMPTS) issues.push(`Generated (${slotCount}) plus own prompts (${custom.length}) come to ${slotCount + custom.length}; the limit is ${MAX_PROMPTS}.`);
  return issues;
}

/** Number the final prompt list P001, P002... (ids are per run; slotId stays stable across checks). */
export const numberPrompts = (ps: Prompt[]) => ps.map((p, i) => ({ ...p, id: `P${String(i + 1).padStart(3, "0")}` }));
