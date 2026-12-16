/**
 * Shared free-tier Gemini JSON helper (with optional Groq fallback).
 * Every call reserves 1 unit of the provider's free quota (server/quota) and
 * refunds it if the provider refuses the request.
 */
import { release, reserve } from "@/server/quota";

export interface StructuredJsonResult<T> {
  ok: true;
  data: T;
  provider: "gemini" | "groq";
}

export interface StructuredJsonFailure {
  ok: false;
  error: string;
}

function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const m = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]) as T;
    } catch {
      return null;
    }
  }
}

async function callGemini<T>(prompt: string, temperature = 0.2): Promise<T | null> {
  const model = process.env.GEMINI_ANALYSIS_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j = await res.json();
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  return parseJson<T>(text);
}

async function callGroq<T>(prompt: string, temperature = 0.2): Promise<T | null> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL ?? "openai/gpt-oss-120b",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature,
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const j = await res.json();
  return parseJson<T>(String(j.choices?.[0]?.message?.content ?? ""));
}

export async function generateStructuredJson<T>(
  prompt: string,
  opts?: { temperature?: number },
): Promise<StructuredJsonResult<T> | StructuredJsonFailure> {
  const temp = opts?.temperature ?? 0.2;
  const providers: { key: "gemini" | "groq"; env: string; fn: (p: string, t: number) => Promise<T | null> }[] = [
    { key: "gemini", env: "GEMINI_API_KEY", fn: callGemini },
    { key: "groq", env: "GROQ_API_KEY", fn: callGroq },
  ];
  const errors: string[] = [];

  for (const p of providers) {
    if (!process.env[p.env]) continue;
    const r = await reserve(p.key);
    if (!r.ok) {
      errors.push(`${p.key} quota exhausted until ${r.retryAt.toISOString()}`);
      continue;
    }
    try {
      const data = await p.fn(prompt, temp);
      if (data !== null) return { ok: true, data, provider: p.key };
      errors.push(`${p.key} returned unparseable JSON`);
    } catch (e) {
      await release(p.key).catch(() => {});
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  return { ok: false, error: errors.length ? errors.join("; ") : "No free AI key configured" };
}

