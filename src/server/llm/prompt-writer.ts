/**
 * Template v3: Claude rewrites each v2 slot (intent + keyword + style) as something a real
 * person would type. Structure stays deterministic (every keyword once per intent), wording
 * is fresh per client. Each line is checked by domain/prompts/validate; failures fall back to
 * the bank draft for that slot, so a run always gets 25 usable prompts.
 */
import { lazySchema } from "./runtime";
import { checkPrompt, HARD } from "@/domain/prompts/validate";
import type { Prompt, ResearchSetup } from "@/domain/types";
import { LlmError, structured } from "./client";

const Output = lazySchema((z) => z.object({
  prompts: z.array(z.object({ id: z.string(), text: z.string() })),
}));

const SYSTEM = `You write search prompts that real shoppers type into AI assistants such as ChatGPT, Perplexity and Gemini.
They are used to measure which sources these assistants cite, so they must read like genuine questions from ordinary people.

For each slot you get an id, an intent, a keyword, a phrasing style and a draft. Rewrite the draft in your own words:
- Keep the intent: Informational = wants to understand; Comparative = weighs two or more options; Instructional = wants to know how to do something ("how to", "how do I", "guide"); Commercial = researching which brand or product is best before buying; Transactional = ready to buy now (where to buy, price, delivery, offers).
- Include the keyword (singular or plural is fine).
- Match the style: question, search (short, lowercase, like a search box), conversational, scenario (a real-life situation), constraint (budget, time or condition), skeptical (doubts or wants honesty), list (asks for a list or comparison table).
- Vary sentence shape across slots. Do not start many prompts the same way.
- Never name any brand, store or website.
- One sentence or two short ones, under 35 words. Use the market's spelling, currency and place names.
Return every id exactly once.`;

export async function writePrompts(setup: ResearchSetup, drafts: Prompt[]): Promise<{ prompts: Prompt[]; accepted: number; error?: string }> {
  const user = JSON.stringify({
    market: setup.market,
    attributes: setup.attributes,
    slots: drafts.map((d) => ({ id: d.id, intent: d.intent, keyword: d.keyword, style: d.style, draft: d.text })),
  });
  let written = new Map<string, string>();
  try {
    const { data } = await structured({ schema: Output(), system: SYSTEM, user, effort: "medium" });
    written = new Map(data.prompts.map((p: { id: string; text: string }) => [p.id, p.text]));
  } catch (e) {
    if (!(e instanceof LlmError)) throw e;
    return { prompts: drafts.map((d) => ({ ...d, origin: "llm-fallback" })), accepted: 0, error: e.message };
  }

  const acceptedTexts: string[] = [];
  let accepted = 0;
  const prompts = drafts.map((d) => {
    const candidate = written.get(d.id) ?? "";
    const issues = checkPrompt(candidate, d, acceptedTexts, setup.brands);
    if (issues.some((i) => HARD.includes(i))) {
      acceptedTexts.push(d.text);
      return { ...d, origin: "llm-fallback" as const };
    }
    accepted++;
    acceptedTexts.push(candidate.trim());
    return { ...d, text: candidate.trim(), persona: null, origin: "llm" as const };
  });
  return { prompts, accepted };
}
