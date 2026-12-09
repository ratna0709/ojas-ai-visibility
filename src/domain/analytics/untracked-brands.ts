/**
 * Brands the AI names that the project does not track. A name counts when the answer puts
 * it in the same breath as a tracked brand: in the same list ("Salomon, Merrell and
 * Columbia") or as a sibling entry in the same bulleted list. That context is what tells a
 * brand from any other capitalised word, with no AI and no cost.
 */
import { passages } from "@/domain/analysis/answer-analysis";
import { DOMAIN_DICTIONARY } from "@/domain/classification/classify";
import type { Brand, Platform, Response } from "@/domain/types";
import { answered } from "./analytics";
import { wilson, type Rate } from "./stats";

export interface UntrackedBrand {
  name: string;
  /** Answers naming it, and that as a share of all answers. */
  answers: number;
  visibility: Rate;
  platforms: Platform[];
  /** Tracked brands it was listed with, most frequent first. */
  listedWith: string[];
  /** A passage naming it, verbatim. */
  example: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WORD = "(?:[A-Z][A-Za-z0-9'’&-]*[A-Za-z0-9]|[A-Z])";
const RUN = new RegExp(`${WORD}(?:\\s+${WORD})*`, "g");
const HEAD = new RegExp(`^(?:The\\s+)?(${RUN.source})\\s*(?:[:(–-]|$)`);
/** What may sit between two names of one list: an optional bracket, then a separator. */
const SEP = /^\s*(?:\([^)]*\))?\s*(?:,\s*(?:and|or)\b|,|;|\/|&|\band\b|\bor\b|\bvs\.?)\s*(?:the\s+)?$/i;
const STOP = new Set(
  "The A An I If It In On At For From With Best Top Why How What When Where Which Who Pros Cons Note Tip Tips Fit Price Cost Width Weight Yes No Not And Or But Also Here This That These Those Look Check Shop Buy Brand Brands Sale Sales Option Options Great Good New Free Other Others Most Many Some You Your They Their We Our US USA UK GTX Choose Go Get Use Try Avoid Consider Skip Pick Visit See Read Ask Start Keep Make Take Find Compare".split(" "),
);

const clean = (s: string) => s.replace(/https?:\/\/\S+/g, " ").replace(/[*_#`]/g, "");

export function untrackedBrands(rs: Response[], brands: Brand[], opts: { minAnswers?: number; limit?: number } = {}): UntrackedBrand[] {
  const ans = answered(rs);
  const namesOf = (b: Brand) => [b.name, ...b.aliases].filter((n) => n && n.trim().length > 1).map((n) => esc(n.trim()));
  const tracked = brands.filter((b) => namesOf(b).length).map((b) => ({ name: b.name, re: new RegExp(`^(?:${namesOf(b).join("|")})\\b`, "i") }));
  if (!tracked.length || !ans.length) return [];
  const trackedOf = (run: string) => tracked.find((t) => t.re.test(run))?.name;
  const texts = ans.map((r) => clean(r.answer));
  const corpus = texts.join("\n");

  // Candidate name runs, with the tracked brands each was listed with.
  const found = new Map<string, Map<string, number>>(); // run -> tracked brand -> times
  const note = (run: string, withBrands: string[]) => {
    const m = found.get(run) ?? new Map<string, number>();
    for (const b of withBrands) m.set(b, (m.get(b) ?? 0) + 1);
    found.set(run, m);
  };
  for (const text of texts) {
    const ps = passages(text);
    // 1. Same list inside a sentence: names joined only by commas, "and", "or", "/".
    for (const p of ps) {
      const runs = [...p.text.matchAll(RUN)].map((m) => ({ text: m[0], start: m.index!, end: m.index! + m[0].length }));
      let chain: typeof runs = [];
      const flush = () => {
        const withBrands = chain.map((r) => trackedOf(r.text)).filter((x): x is string => !!x);
        if (chain.length > 1 && withBrands.length) for (const r of chain) if (!trackedOf(r.text)) note(r.text, withBrands);
        chain = [];
      };
      for (const r of runs) {
        if (chain.length && !SEP.test(p.text.slice(chain[chain.length - 1].end, r.start))) flush();
        chain.push(r);
      }
      flush();
    }
    // 2. Sibling entries of one bulleted list: "- Salomon: ..." next to "- Merrell: ...".
    let block: string[] = [];
    const flushBlock = () => {
      const heads = block.map((t) => HEAD.exec(t)?.[1]).filter((h): h is string => !!h && h.split(" ").length <= 3);
      const withBrands = heads.map(trackedOf).filter((x): x is string => !!x);
      if (withBrands.length) for (const h of heads) if (!trackedOf(h)) note(h, withBrands);
      block = [];
    };
    for (const p of ps) {
      if (p.listItem) block.push(p.text.trim());
      else flushBlock();
    }
    flushBlock();
  }

  // A run may be "Merrell Moab Speed": the brand is the first word, unless the first two
  // words (almost) always come together ("New Balance", "Topo Athletic").
  const times = (re: RegExp) => corpus.match(re)?.length ?? 0;
  const byName = new Map<string, Map<string, number>>();
  for (const [run, withBrands] of found) {
    const [w1, w2] = run.split(/\s+/);
    const solo = times(new RegExp(`\\b${esc(w1)}\\b`, "g"));
    const pair = w2 ? times(new RegExp(`\\b${esc(w1)}\\s+${esc(w2)}\\b`, "g")) : 0;
    const paired = !!w2 && solo > 0 && pair / solo >= 0.8;
    // A stop word may only open a two-word name ("New Balance", "On Running").
    if ((STOP.has(w1) && !paired) || w1.length < 2) continue;
    const name = paired ? `${w1} ${w2}` : w1;
    // Shops and other known websites (REI, Amazon, Reddit) are not rival brands.
    if (trackedOf(name) || DOMAIN_DICTIONARY[`${name.toLowerCase().replace(/[^a-z0-9]/g, "")}.com`]) continue;
    const m = byName.get(name) ?? new Map<string, number>();
    for (const [b, n] of withBrands) m.set(b, (m.get(b) ?? 0) + n);
    byName.set(name, m);
  }

  const out: UntrackedBrand[] = [];
  for (const [name, withBrands] of byName) {
    // Short names ("On") must match case exactly; longer ones may be written HOKA / Hoka.
    const re = new RegExp(`\\b${esc(name)}\\b`, name.length <= 3 ? "" : "i");
    const hits = ans.filter((_, i) => re.test(texts[i]));
    // Listed with a tracked brand at least twice: once can be a coincidence of wording.
    const listings = [...withBrands.values()].reduce((a, b) => a + b, 0);
    if (hits.length < (opts.minAnswers ?? 2) || listings < 2) continue;
    const example = passages(clean(hits[0].answer)).find((p) => re.test(p.text))?.text ?? "";
    out.push({
      name,
      answers: hits.length,
      visibility: wilson(hits.length, ans.length),
      platforms: [...new Set(hits.map((r) => r.platform))],
      listedWith: [...withBrands.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b),
      example: example.slice(0, 240),
    });
  }
  return out.sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name)).slice(0, opts.limit ?? 20);
}
