/**
 * Claude writes the executive-summary findings from computed facts only.
 * Guardrails: it never sees raw answers (no room to invent), each finding names the fact
 * keys it relies on, and any finding with a number not present in the facts is dropped.
 * If fewer than 3 findings survive, the rule-based findings are used instead.
 */
import { lazySchema } from "./runtime";
import { unverifiedNumbers } from "@/domain/analytics/findings";
import { LlmError, structured } from "./client";

const Output = lazySchema((z) => z.object({
  findings: z.array(z.object({ text: z.string(), evidence: z.array(z.string()) })),
}));

const SYSTEM = `You are an analyst writing the key findings of an AI-search visibility report for a marketing team.
You get computed facts as JSON: how often AI assistants mention and cite the client and competitors, which source types they cite for each kind of question, and the top opportunities.
Write 4 to 6 findings, most important first. Each is one or two plain sentences a marketer can act on.
Rules:
- Use only the facts given. Copy every number exactly as it appears in the facts (for example "34%"); never calculate new numbers.
- Say what it means for the client, not only what the number is.
- No hype, no hedging boilerplate.
- In "evidence", list the fact keys you used (for example "client.mentionRate", "leadingSourceByIntent").`;

export async function writeFindings(facts: object): Promise<{ findings: string[]; source: "llm" | "rules"; dropped: number; error?: string }> {
  try {
    const { data } = await structured({ schema: Output(), system: SYSTEM, user: JSON.stringify(facts), effort: "medium", maxTokens: 8000 });
    const ok = data.findings.filter((f: { text: string }) => f.text.trim() && unverifiedNumbers(f.text, facts).length === 0);
    if (ok.length < 3) return { findings: [], source: "rules", dropped: data.findings.length - ok.length, error: "Too few findings passed the number check" };
    return { findings: ok.map((f: { text: string }) => f.text.trim()), source: "llm", dropped: data.findings.length - ok.length };
  } catch (e) {
    if (!(e instanceof LlmError)) throw e;
    return { findings: [], source: "rules", dropped: 0, error: e.message };
  }
}
