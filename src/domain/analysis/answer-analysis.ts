/**
 * Reads one AI answer and records, for every tracked brand it names:
 *  - rank: order of first appearance among tracked brands (1 = named first)
 *  - recommended: put forward as a pick (list item or recommend wording), not just mentioned
 *  - sentiment: -1..1 from the sentences about that brand
 *  - evidence: the passage the judgement came from, copied verbatim from the answer
 *
 * Pure and deterministic, so every number can be reproduced. When AI is on, the server may
 * refine `recommended` and `sentiment` with Claude (server/llm/answer-analyst), but only
 * if Claude's quoted evidence is found in the answer; rank always comes from here.
 */
import type { Brand, BrandInsight } from "@/domain/types";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameRe = (names: string[]) => new RegExp(`\\b(?:${names.filter(Boolean).map(esc).join("|")})\\b`, "i");

const LIST_ITEM = /^\s*(?:\d+[.)]|[-*•]|#{1,4})\s+/;

const POSITIVE = [
  "best", "top pick", "recommend", "recommended", "go-to", "standout", "excellent", "great", "reliable", "trusted",
  "popular", "loved", "favourite", "favorite", "high quality", "high-quality", "durable", "comfortable", "affordable",
  "value for money", "good value", "well made", "well-made", "premium", "authentic", "praised", "worth it", "ideal",
  "strong", "leading", "impressive", "solid",
];
const NEGATIVE = [
  "avoid", "poor", "worst", "overpriced", "expensive", "complaints", "complaint", "issues", "problems", "unreliable",
  "cheap quality", "low quality", "disappointing", "mixed reviews", "slow delivery", "returns are difficult", "fake",
  "scam", "not recommended", "falls short", "lacks", "weak", "inconsistent", "criticised", "criticized", "drawback", "fails", "fail", "leaks", "overhyped", "not worth", "runs narrow", "wears out",
];
const RECOMMEND = /\b(best|top pick|our pick|recommend(?:ed)?|go-to|standout|worth (?:it|considering|a look)|ideal for|great choice|first choice|stands out)\b/i;
const NOT_RECOMMEND = /\b(avoid|not recommended|skip|steer clear|wouldn't recommend|would not recommend)\b/i;
const NEGATION = /\b(not|no|never|isn't|aren't|wasn't|don't|doesn't|hardly|lack of)\s+(?:\w+\s+){0,2}$/i;

/** Words that introduce examples: brands after them are mentioned, not picked. */
const EXAMPLE_CUE = /\b(like|such as|e\.g\.?|including|incl\.|for example|for instance|brands available|available brands|carr(?:y|ies)|stocks?|sells?)\b/gi;
/** Labels that introduce an inventory rather than a pick ("Brands available: A, B, C"). */
const INVENTORY_LABEL = /\b(available|stocks?|carr(?:y|ies)|sold|sells?|retailers?|stores?|marketplaces?|websites?)\b/i;

const unmark = (s: string) =>
  s
    .replace(LIST_ITEM, "")
    .replace(/[*_#`"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Starts of the entries in a passage: the passage itself, and after a short label ("Gold Standard: X, Y"). */
function entryStarts(t: string): string[] {
  const starts = [t];
  const colon = t.indexOf(":");
  if (colon > 0 && colon < 70 && t.slice(0, colon).split(" ").length <= 8 && !INVENTORY_LABEL.test(t.slice(0, colon))) {
    const post = t.slice(colon + 1).trim();
    // Split the list after the label at top-level commas / "and" / "or" (not inside brackets).
    let depth = 0;
    let from = 0;
    starts.push(post);
    for (let i = 0; i < post.length; i++) {
      const ch = post[i];
      // After "like / such as / e.g." the rest of the list is examples, not entries.
      if (new RegExp(EXAMPLE_CUE.source, "i").test(post.slice(0, i))) break;
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0 && ch === ",") from = i + 1;
      else continue;
      if (from === i + 1) starts.push(post.slice(from).replace(/^\s*(?:and|or)?\s*/i, ""));
    }
  }
  return starts;
}

/**
 * How a passage names a brand:
 *  - "lead": the brand heads an entry ("1. Salomon", "HOKA (Best for cushion)", "Gold Standard: Hoka")
 *  - "example": only inside brackets or after "like / such as / e.g." ("brand sites (like Hoka)")
 *  - "mention": anything else
 */
export function brandRole(passage: string, names: string[]): "lead" | "example" | "mention" {
  const t = unmark(passage);
  const alt = names.filter(Boolean).map(esc).join("|");
  const head = new RegExp(`^(?:the\\s+)?(?:${alt})\\b`, "i");
  if (entryStarts(t).some((s) => head.test(s))) return "lead";
  const any = new RegExp(`\\b(?:${alt})\\b`, "gi");
  let m: RegExpExecArray | null;
  let allExample = true;
  while ((m = any.exec(t))) {
    const before = t.slice(0, m.index);
    const depth = (before.match(/\(/g)?.length ?? 0) - (before.match(/\)/g)?.length ?? 0);
    const clause = before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf(":"), before.lastIndexOf(";")) + 1);
    if (!(depth > 0 || new RegExp(EXAMPLE_CUE.source, "i").test(clause))) allExample = false;
  }
  return allExample ? "example" : "mention";
}

function count(text: string, words: string[]) {
  let n = 0;
  const lower = text.toLowerCase();
  for (const w of words) {
    const re = new RegExp(`\\b${esc(w)}\\b`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      // "not reliable" counts the other way
      if (NEGATION.test(lower.slice(Math.max(0, m.index - 30), m.index))) n--;
      else n++;
    }
  }
  return n;
}

/** Answer split into passages: list items when the answer is a list, otherwise sentences. */
export function passages(answer: string): { text: string; listItem: boolean }[] {
  const lines = answer.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: { text: string; listItem: boolean }[] = [];
  for (const line of lines) {
    if (LIST_ITEM.test(line)) out.push({ text: line.replace(LIST_ITEM, ""), listItem: true });
    else for (const s of line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)) if (s.trim()) out.push({ text: s.trim(), listItem: false });
  }
  return out;
}

export function sentimentOf(text: string) {
  const pos = count(text, POSITIVE);
  const neg = count(text, NEGATIVE);
  const total = Math.abs(pos) + Math.abs(neg);
  return total ? Math.max(-1, Math.min(1, (pos - neg) / total)) : 0;
}

export function analyzeAnswer(answer: string, brands: Brand[]): BrandInsight[] {
  const text = answer.replace(/https?:\/\/\S+/g, " ");
  const ps = passages(text);
  const found: BrandInsight[] = [];
  for (const b of brands) {
    const re = nameRe([b.name, ...b.aliases]);
    const first = re.exec(text);
    if (!first) continue;
    const mine = ps.filter((p) => re.test(p.text));
    // Passages naming several brands say less about each one: weight them down.
    const others = brands.filter((o) => o !== b);
    let sum = 0;
    let weight = 0;
    for (const p of mine) {
      const shared = others.some((o) => nameRe([o.name, ...o.aliases]).test(p.text));
      const w = shared ? 0.5 : 1;
      sum += sentimentOf(p.text) * w;
      weight += w;
    }
    const names = [b.name, ...b.aliases];
    const roles = mine.map((p) => ({ p, role: brandRole(p.text, names) }));
    // Picked: the brand heads a list entry or a short line, or a passage recommends it
    // directly. Named only as an example ("sites like Hoka") is a mention, not a pick.
    const headedBy = roles.find(({ p, role }) => role === "lead" && count(p.text, NEGATIVE) <= 0 && (p.listItem || unmark(p.text).split(" ").length <= 14 || sentimentOf(p.text) > 0));
    const pushedBy = roles.find(({ p, role }) => role !== "example" && RECOMMEND.test(p.text));
    const headed = !!headedBy;
    const pushed = !!pushedBy;
    const warned = mine.some((p) => NOT_RECOMMEND.test(p.text));
    const sentiment = weight ? +(sum / weight).toFixed(2) : 0;
    found.push({
      brand: b.name,
      rank: first.index, // replaced by order below
      recommended: (headed || pushed) && !warned && sentiment > -0.3,
      sentiment,
      // The passage the call rests on, so a reviewer can see why.
      evidence: ((mine.find((p) => NOT_RECOMMEND.test(p.text)) ?? headedBy?.p ?? pushedBy?.p ?? mine[0])?.text ?? "").slice(0, 240),
      method: "rules",
    });
  }
  found.sort((a, b) => a.rank - b.rank).forEach((f, i) => (f.rank = i + 1));
  return found;
}
