/**
 * Drafts the modifier palette for one keyword with a free model (Gemini, else Groq).
 * This is the only AI step of prompt generation: the 25 prompts are then assembled by rules
 * (domain/prompts/ecosystem). Without a key, or if the call fails, a generic palette is used.
 * One call per keyword; it spends one unit of that provider's free daily quota.
 */
import { PALETTE_COLUMNS, cleanPalette, genericPalette, type EcoInput, type Palette } from "@/domain/prompts/ecosystem";
import { release, reserve } from "@/server/quota";

const MARKET_NAME: Record<string, string> = { "India-EN": "India (₹)", "US-EN": "United States ($)", "UK-EN": "United Kingdom (£)", "UAE-EN": "UAE (AED)" };

function instructions(input: EcoInput) {
  const cols = PALETTE_COLUMNS.map((c) => `- ${c.key}: ${c.label} — ${c.hint}`).join("\n");
  return `Build a modifier palette for the product keyword "${input.keyword}" for shoppers in ${MARKET_NAME[input.market] ?? input.market}.
Return JSON only: {"core": "<keyword, singular>", "verb": "<one verb for how-to questions, e.g. wear, drape, use, cook with>", "values": {<column>: [strings]}}.
Columns (8-12 values each, 4-6 for competitors):
${cols}
Rules: values are short (1-5 words), lowercase except proper nouns, real and common in that market, localised (currency, festivals, seasons).
nounVariants are singular and must each contain the keyword or a natural form of it. audience, fit and occasion must read naturally after "for". location must start with its preposition (in, at, from, for).
price uses the market currency and starts with under/above/between. Never use any brand name except in competitors.${input.excluded.length ? ` Never mention: ${input.excluded.join(", ")}.` : ""}${input.competitors.length ? ` Known competitors: ${input.competitors.join(", ")}.` : ""}`;
}

function parse(text: string) {
  const m = text.match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]) : null;
}

async function viaGemini(prompt: string) {
  const model = process.env.GEMINI_PALETTE_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j = await res.json();
  return parse((j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join(""));
}

async function viaGroq(prompt: string) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({ model: process.env.GROQ_MODEL ?? "openai/gpt-oss-120b", messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" }, temperature: 0.4 }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const j = await res.json();
  return parse(String(j.choices?.[0]?.message?.content ?? ""));
}

/** Enough values to fill all 25 patterns without repeating a value more than 3 times. */
function usable(p: Palette) {
  const v = p.values;
  return v.nounVariants.length >= 4 && v.usp.length >= 3 && v.material.length >= 3 && v.occasion.length >= 3;
}

export async function draftPalette(input: EcoInput): Promise<{ palette: Palette; note: string }> {
  const prompt = instructions(input);
  const providers: { key: "gemini" | "groq"; env: string; name: string; call: (p: string) => Promise<unknown> }[] = [
    { key: "gemini", env: "GEMINI_API_KEY", name: "Gemini", call: viaGemini },
    { key: "groq", env: "GROQ_API_KEY", name: "Groq", call: viaGroq },
  ];
  const errors: string[] = [];
  for (const p of providers) {
    if (!process.env[p.env]) continue;
    if (!(await reserve(p.key)).ok) {
      errors.push(`${p.name} free quota used up today`);
      continue;
    }
    try {
      const raw = (await p.call(prompt)) as Partial<Palette> | null;
      const palette = raw ? cleanPalette(raw, input, "ai") : null;
      if (palette && usable(palette)) return { palette, note: `Palette drafted by ${p.name} (free). Prompts built by rules.` };
      errors.push(`${p.name} gave too few values`);
    } catch (e) {
      await release(p.key).catch(() => {});
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  const why = errors.length ? errors.join("; ") : "no free AI key set";
  return { palette: genericPalette(input), note: `Generic palette used (${why}). Edit the palette for better prompts.` };
}
