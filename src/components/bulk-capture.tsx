"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button, Card, CardHeader } from "@/components/ui";
import { batchMessage, exportSheet, parseBulk } from "@/domain/capture/bulk";

/** Prompts per message: more makes the assistant shorten or cut off its reply. */
const BATCH = 5;
import type { Platform, Run } from "@/domain/types";

/**
 * Bulk capture for ChatGPT / Perplexity: download every prompt as one sheet, fill in the answers
 * (with their links), and import them all at once. ChatGPT's own data export (conversations.json)
 * can be imported too: it brings every answer with its cited links.
 */
export function BulkCapture({ run, platforms, onSaved }: { run: Run; platforms: Platform[]; onSaved: () => void }) {
  const [platform, setPlatform] = useState<Platform>(platforms[0]);
  const [text, setText] = useState("");
  const batches = Array.from({ length: Math.ceil(run.prompts.length / BATCH) }, (_, i) => run.prompts.slice(i * BATCH, i * BATCH + BATCH));
  const batchUrl = (b: Run["prompts"]) => {
    const msg = encodeURIComponent(batchMessage(b, run.setup.market));
    return platform === "ChatGPT" ? `https://chatgpt.com/?hints=search&q=${msg}` : `https://www.perplexity.ai/search?q=${msg}`;
  };
  // A large file (ChatGPT's export) is kept out of the text box and read in the browser.
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function download() {
    const blob = new Blob([exportSheet(run.prompts, platform, run.setup.name)], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${run.setup.name.replace(/[^\w-]+/g, "-")}-${platform}-prompts.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function copyPrompts() {
    await navigator.clipboard.writeText(run.prompts.map((p, i) => `${i + 1}. ${p.text}`).join("\n"));
    setMsg({ ok: true, text: `Copied all ${run.prompts.length} prompts.` });
  }

  async function readFile(f: File) {
    setFile({ name: f.name, content: await f.text() });
    setText("");
    setMsg(null);
  }

  async function importAll() {
    setBusy(true);
    setMsg(null);
    try {
      const { answers, format } = parseBulk(file?.content ?? text, run.prompts);
      if (!answers.length) throw new Error(format === "sheet" ? "No answers found: keep the === lines and paste each answer under ANSWER:" : "No answers found: none of the chats match these prompts word for word.");
      const res = await fetch(`/api/runs/${run.id}/captures`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ platform, answers }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `Import failed (${res.status})`);
      setMsg({
        ok: true,
        text: `Imported ${j.saved} ${platform} answers with ${j.citations} citations${j.missing ? `; ${j.missing} prompts still have no answer` : ""}.${j.citations === 0 ? " No links were found: copy answers with the copy button so their sources come along." : ""}`,
      });
      setText("");
      setFile(null);
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Bulk capture" subtitle="All prompts out in one file, all answers back in one import. Citations come from the links in each answer." />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Platform" className="h-9 rounded-lg border border-slate-300 px-2 text-sm" value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
            {platforms.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <Button variant="secondary" onClick={download}>
            <Download className="h-4 w-4" /> Export prompt sheet
          </Button>
          <Button variant="ghost" onClick={copyPrompts}>
            Copy all prompts
          </Button>
        </div>
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
          <p className="text-sm font-semibold text-slate-900">Fast way: {batches.length} messages instead of {run.prompts.length} chats</p>
          <p className="mt-1 text-xs text-slate-600">
            Each button opens {platform} with {BATCH} prompts already typed in (web search on). Press Enter, wait for the full reply, copy it with the copy button, and paste it below. Paste all
            replies one after another, then import once.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {batches.map((b, i) => (
              <a
                key={i}
                href={batchUrl(b)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Ask batch {i + 1} of {batches.length}
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            One chat answering {BATCH} questions can word things a little differently from {BATCH} separate chats. For the most exact numbers, ask prompts one by one in the queue below.
          </p>
        </div>
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer">Other ways: prompt sheet{platform === "ChatGPT" ? " or ChatGPT data export" : ""}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Export the sheet, ask each prompt in {platform}, and paste each answer (with its copy button) under its ANSWER line.</li>
            {platform === "ChatGPT" && <li>Or upload ChatGPT&apos;s own export: Settings → Data controls → Export data, then conversations.json from the emailed zip.</li>}
          </ol>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50">
            <Upload className="h-4 w-4" /> Choose file (.txt or conversations.json)
            <input type="file" accept=".txt,.md,.json" className="hidden" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
          </label>
          <span className="text-xs text-slate-500">{file ? `Loaded ${file.name}` : "or paste the filled sheet below"}</span>
        </div>
        <textarea aria-label="Bulk answers" className="h-40 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste each reply here, one after another (=== eco-INF-01 === …)" />
        <Button onClick={importAll} disabled={(!text.trim() && !file) || busy}>
          {busy ? "Importing…" : `Import ${platform} answers`}
        </Button>
        {msg && <p className={msg.ok ? "text-sm text-emerald-700" : "text-sm text-red-700"}>{msg.text}</p>}
      </div>
    </Card>
  );
}
