/**
 * Bulk capture for paste-in platforms (ChatGPT, Perplexity): export every prompt as one sheet,
 * then import all answers at once. Two import formats are read:
 *  1. The exported sheet, filled in: each answer under its "=== <id> ===" marker.
 *  2. ChatGPT's own data export (conversations.json): each user message is matched to a
 *     prompt by its wording, and the reply after it is taken with every link it cites.
 * Citations are the links in the answer (or in ChatGPT's citation metadata), so they count.
 */
import type { Prompt } from "@/domain/types";

export interface BulkAnswer {
  promptId: string;
  text: string;
}

const MARK = (id: string) => `=== ${id} ===`;
const ANSWER_HINT = "(paste the full answer here, with its sources/links)";

/** One text sheet: every prompt with an empty answer slot under its marker. */
export function exportSheet(prompts: Prompt[], platform: string, runName: string): string {
  const head = [
    `Prompt Radar: ${runName} · ${platform}`,
    `How to use: ask each prompt in ${platform}, copy the whole answer with its copy button (so links and sources come along),`,
    `paste it under ANSWER, keep the === lines as they are, then import this file on the Collect page.`,
    "",
  ];
  const body = prompts.flatMap((p) => [MARK(p.id), `PROMPT: ${p.text}`, "ANSWER:", ANSWER_HINT, ""]);
  return [...head, ...body].join("\n");
}

/**
 * One message for a chat assistant holding several prompts: it is asked to search the web,
 * answer each prompt on its own, and reply in the sheet format, so the reply imports as is.
 */
export function batchMessage(prompts: Prompt[], market: string): string {
  return [
    `Answer each of the ${prompts.length} questions below separately, as if each were asked in a new chat by a shopper in ${market}. Search the web for each one.`,
    "Reply in exactly this format for every question, keeping the === lines unchanged:",
    "=== <id> ===",
    "<your full answer, naming any brands, shops or websites you would recommend>",
    "Sources:",
    "<one full https:// link per line for every source you used>",
    "",
    ...prompts.map((p) => `=== ${p.id} ===\n${p.text}`),
  ].join("\n");
}

/** Reads a filled-in sheet. Empty or untouched answers are skipped. */
export function parseSheet(text: string, prompts: Prompt[]): BulkAnswer[] {
  const ids = new Set(prompts.map((p) => p.id));
  // Markers may come back bolded, as headings or escaped (**=== id ===**, ### === id ===, \=== id ===).
  const parts = text.split(/^[#*>\\\s]*===\s*(.+?)\s*===[*\s]*$/m);
  const best = new Map<string, string>();
  for (let i = 1; i < parts.length; i += 2) {
    const id = parts[i].replace(/[*`]/g, "").trim();
    if (!ids.has(id)) continue;
    const block = parts[i + 1] ?? "";
    const after = block.split(/^ANSWER:\s*$/m)[1] ?? block.replace(/^PROMPT:.*$/m, "");
    const answer = after.replace(ANSWER_HINT, "").trim();
    // A prompt can appear twice (e.g. ChatGPT repeats a marker); keep the fuller answer.
    if (answer && answer.length > (best.get(id)?.length ?? 0)) best.set(id, answer);
  }
  return [...best].map(([promptId, text]) => ({ promptId, text }));
}

// ---------- ChatGPT data export (conversations.json) ----------

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

interface Node {
  message?: { author?: { role?: string }; content?: { parts?: unknown[] }; metadata?: unknown; create_time?: number } | null;
  parent?: string | null;
  children?: string[];
}

const textOf = (n?: Node) => (n?.message?.content?.parts ?? []).filter((p): p is string => typeof p === "string").join("\n").trim();

/** Every http(s) link anywhere in the reply, its citation metadata included. */
function linksIn(value: unknown): string[] {
  const found = JSON.stringify(value ?? "").match(/https?:\/\/[^\s"'\\)\]<>]+/g) ?? [];
  return [...new Set(found)];
}

/** Reads ChatGPT's conversations.json and returns the latest answer for each matching prompt. */
export function parseChatGptExport(json: unknown, prompts: Prompt[]): BulkAnswer[] {
  const byText = new Map(prompts.map((p) => [norm(p.text), p.id]));
  const best = new Map<string, { text: string; at: number }>();
  const convs = Array.isArray(json) ? json : [];
  for (const conv of convs as { mapping?: Record<string, Node> }[]) {
    const map = conv?.mapping ?? {};
    for (const node of Object.values(map)) {
      if (node.message?.author?.role !== "user") continue;
      const id = byText.get(norm(textOf(node)));
      if (!id) continue;
      // The reply: the assistant message(s) that follow this one.
      let reply: Node | undefined;
      let next = node.children?.[0];
      while (next && map[next]) {
        const n = map[next];
        if (n.message?.author?.role === "assistant" && textOf(n)) reply = n;
        if (n.message?.author?.role === "user") break;
        next = n.children?.[0];
      }
      const answer = textOf(reply);
      if (!answer) continue;
      const links = linksIn(reply?.message?.metadata).filter((u) => !answer.includes(u));
      const text = links.length ? `${answer}\n\nSources:\n${links.join("\n")}` : answer;
      const at = reply?.message?.create_time ?? 0;
      if (!best.has(id) || at >= best.get(id)!.at) best.set(id, { text, at });
    }
  }
  return [...best].map(([promptId, v]) => ({ promptId, text: v.text }));
}

/** Picks the format by content: JSON means a ChatGPT export, anything else a filled sheet. */
export function parseBulk(raw: string, prompts: Prompt[]): { answers: BulkAnswer[]; format: "chatgpt-export" | "sheet" } {
  const t = raw.trim();
  if (t.startsWith("[") || t.startsWith("{")) {
    try {
      const json = JSON.parse(t);
      return { answers: parseChatGptExport(Array.isArray(json) ? json : [json], prompts), format: "chatgpt-export" };
    } catch {
      /* not JSON: read as a sheet */
    }
  }
  return { answers: parseSheet(t, prompts), format: "sheet" };
}
