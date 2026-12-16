/**
 * Writes the 25 prompts for one keyword with a free model (Gemini, else Groq), one call.
 * The 25 slots (intent, tags, aim) stay fixed so checks compare like with like; the AI only
 * words each slot naturally for this keyword. Every AI prompt goes through the same QA rules;
 * a prompt that fails keeps the rule-built wording, so the sheet never gets worse than rules.
 */
import { PATTERNS, PATTERN_GUIDE, checkRows, generateEcosystem, qaPass, type EcoInput, type EcoPrompt, type Palette } from "@/domain/prompts/ecosystem";
import { release, reserve } from "@/server/quota";

const MARKET_NAME: Record<string, string> = { "India-EN": "India (₹)", "US-EN": "United States ($)", "UK-EN": "United Kingdom (£)", "UAE-EN": "UAE (AED)" };

function instructions(input: EcoInput, previous: string[]) {
  const slots = PATTERNS.map((p) => `${p.id} | ${p.intent} | ${PATTERN_GUIDE[p.id]}`).join("\n");
  return `You write the questions real shoppers in ${MARKET_NAME[input.market] ?? input.market} type into ChatGPT, Perplexity or Google about "${input.keyword}".
First work out what "${input.keyword}" really is: its real types, materials, uses, buyers, occasions and price range in that market. Use only facts that are true for it.
Write exactly one prompt for each slot below (id | intent | what it asks).
Rules:
- Sound like a real person typing: simple, natural, specific to "${input.keyword}". No stacked adjectives, at most two details per prompt.
- Never combine details that do not go together (e.g. a fabric with an unrelated use).
- 6 to 20 words. Include "${input.keyword}" or a natural form of it.
- Informational, Comparative and Instructional prompts are questions ending with "?". Commercial and Transactional prompts may be short search-style phrases.
- No brand names${input.excluded.length ? `; never mention ${input.excluded.join(", ")}` : ""}.${input.competitors.length ? ` Only CMP-04 names brands: ${input.client ? `${input.client} vs ${input.competitors[0]}` : `use ${input.competitors.slice(0, 2).join(" and ")}`}.` : " CMP-04 asks how brands compare, without names."}
- Each prompt a different angle; vary how they start and vary the phrasing pattern.${previous.length ? `\n- Do not repeat these earlier wordings or their sentence structures:\n${previous.slice(0, 100).map((t) => `  ${t}`).join("\n")}` : ""}
Slots:
${slots}
Return JSON only: {"prompts":[{"id":"INF-01","text":"..."}, ...]}`;
}

/** Reads {"prompts":[{id,text}]}; if the JSON is malformed, pulls each id/text pair out directly. */
const parse = (text: string) => {
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?|```$/g, ""));
  } catch {
    const prompts = [...text.matchAll(/"id"\s*:\s*"([A-Z]{3}-\d{2})"\s*,\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/g)].map((m) => ({ id: m[1], text: JSON.parse(`"${m[2]}"`) }));
    return { prompts };
  }
};

async function viaGemini(prompt: string) {
  const model = process.env.GEMINI_PALETTE_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }),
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
    body: JSON.stringify({ model: process.env.GROQ_MODEL ?? "openai/gpt-oss-120b", messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" }, temperature: 0.9 }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const j = await res.json();
  return parse(String(j.choices?.[0]?.message?.content ?? ""));
}

export async function writeEcosystem(input: EcoInput, palette: Palette, seed: number, previous: string[] = []): Promise<{ rows: EcoPrompt[]; note: string; ai: number }> {
  const base = generateEcosystem(input, palette, seed);
  const providers = [
    { key: "gemini" as const, env: "GEMINI_API_KEY", name: "Gemini", call: viaGemini },
    { key: "groq" as const, env: "GROQ_API_KEY", name: "Groq", call: viaGroq },
  ];
  const errors: string[] = [];
  for (const p of providers) {
    if (!process.env[p.env]) continue;
    if (!(await reserve(p.key)).ok) {
      errors.push(`${p.name} free quota used up today`);
      continue;
    }
    try {
      const out = await p.call(instructions(input, previous));
      const texts = new Map<string, string>();
      for (const x of Array.isArray(out) ? out : Array.isArray(out?.prompts) ? out.prompts : []) if (x?.id && typeof x.text === "string" && x.text.trim()) texts.set(String(x.id).trim(), x.text.replace(/\s+/g, " ").trim());
      if (texts.size < 20) {
        errors.push(`${p.name} returned ${texts.size} prompts`);
        continue;
      }
      // Take the AI wording, check it, and keep the rule wording for any slot that fails.
      const tried = checkRows(base.map((r) => (texts.has(r.patternId!) ? { ...r, text: texts.get(r.patternId!)!, origin: "llm" as const, build: [PATTERN_GUIDE[r.patternId!]] } : r)), input, palette);
      const merged = checkRows(tried.map((r, i) => (r.origin === "llm" && !qaPass(r.qa) ? base[i] : r)), input, palette);
      const ai = merged.filter((r) => r.origin === "llm").length;
      return { rows: merged, ai, note: `${ai}/25 prompts written for "${input.keyword}" by ${p.name} (free) and passed the QA rules${ai < 25 ? "; the rest use the rule template" : ""}.` };
    } catch (e) {
      await release(p.key).catch(() => {});
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { rows: base, ai: 0, note: `Rule template used (${errors.join("; ") || "no free AI key set"}).` };
}
