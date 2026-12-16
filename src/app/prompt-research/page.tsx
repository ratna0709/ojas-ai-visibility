"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Play, Send, Sparkles, Upload } from "lucide-react";
import { Badge, Button, Card, CardHeader, inputCls } from "@/components/ui";
import { PROMPT_RESEARCH_STEPS, type PromptResearchItem, type PromptResearchSession, type PromptResearchSourceStatus } from "@/domain/prompt-research/types";
import type { Project } from "@/domain/projects/types";
import type { CrawlJob } from "@/domain/crawler/types";

interface Capabilities {
  crawler?: { crawl4ai: boolean; nodeFallback: boolean };
  discovery?: { tavily: boolean; brave: boolean };
  researchSources?: { reddit: boolean; amazon: boolean; flipkart: boolean };
  quotas?: Record<string, { used: number; limit: number; period: string }>;
}

interface SessionDetail {
  session: PromptResearchSession;
  sources: PromptResearchSourceStatus[];
  items: PromptResearchItem[];
  crawlJob: CrawlJob | null;
  failedUrls: { url: string; error: string }[];
}

export default function PromptResearchPage() {
  const [sessions, setSessions] = useState<PromptResearchSession[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [activeId, setActiveId] = useState<string>("");
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [market, setMarket] = useState("India-EN");
  const [projectId, setProjectId] = useState("");
  const [salesText, setSalesText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const loadList = useCallback(async () => {
    const [sRes, pRes, cRes] = await Promise.all([
      fetch("/api/prompt-research"),
      fetch("/api/projects"),
      fetch("/api/capabilities"),
    ]);
    if (sRes.ok) {
      const sj = (await sRes.json()) as { sessions: PromptResearchSession[] };
      setSessions(sj.sessions);
      if (!activeId && sj.sessions[0]) setActiveId(sj.sessions[0].id);
    }
    if (pRes.ok) {
      const pj = await pRes.json();
      setProjects(Array.isArray(pj) ? pj : pj.projects ?? []);
    }
    if (cRes.ok) setCaps(await cRes.json());
  }, [activeId]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return;
    const res = await fetch(`/api/prompt-research/${id}`);
    if (res.ok) setDetail(await res.json());
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (activeId) loadDetail(activeId);
  }, [activeId, loadDetail]);

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    if (!domain.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/prompt-research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name || domain, clientDomain: domain, market, projectId: projectId || undefined }),
      });
      if (res.ok) {
        const j = (await res.json()) as { session: PromptResearchSession };
        setActiveId(j.session.id);
        setName("");
        setDomain("");
        await loadList();
        await loadDetail(j.session.id);
      }
    } finally {
      setBusy(false);
    }
  }

  async function runStep(stepNumber: number) {
    if (!activeId) return;
    setBusy(true);
    setNotice("");
    try {
      await fetch(`/api/prompt-research/${activeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run_step", stepNumber }),
      });
      await loadDetail(activeId);
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  async function uploadSalesFile(file: File) {
    if (!activeId) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/prompt-research/${activeId}`, { method: "POST", body: fd });
      const j = await res.json();
      setNotice(`Imported ${j.imported ?? 0} sales items from ${file.name}.`);
      await loadDetail(activeId);
    } finally {
      setBusy(false);
    }
  }

  async function importSalesNotes() {
    if (!activeId || !salesText.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/prompt-research/${activeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "import_text", text: salesText }),
      });
      const j = await res.json();
      setSalesText("");
      setNotice(`Imported ${j.imported ?? 0} sales notes/questions.`);
      await loadDetail(activeId);
    } finally {
      setBusy(false);
    }
  }

  async function toggleItem(item: PromptResearchItem) {
    if (!activeId) return;
    await fetch(`/api/prompt-research/${activeId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "update_items", items: [{ ...item, selected: !item.selected }] }),
    });
    await loadDetail(activeId);
  }

  async function generatePrompts() {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/prompt-research/${activeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "generate_prompts" }),
      });
      const j = await res.json();
      setNotice(`Generated ${j.prompts?.length ?? 0} AI search prompts.`);
      await loadDetail(activeId);
    } finally {
      setBusy(false);
    }
  }

  async function sendToProject(targetProjectId: string) {
    if (!activeId || !targetProjectId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/prompt-research/${activeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "send_to_project", projectId: targetProjectId }),
      });
      const j = await res.json();
      setNotice(`Sent ${j.added ?? 0} approved prompts to project (total custom prompts: ${j.total ?? 0}).`);
    } finally {
      setBusy(false);
    }
  }

  const generatedPrompts = detail?.items.filter((i) => i.kind === "generated_prompt") ?? [];
  const researchItems = detail?.items.filter((i) => i.kind !== "generated_prompt") ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Prompt Research</h1>
          <p className="mt-1 text-sm text-slate-500">
            8-step research pipeline to discover, review, and feed customer prompts into OJAS.
          </p>
        </div>
        {caps?.quotas && (
          <div className="flex flex-wrap gap-2 text-xs">
            {["gemini", "tavily", "brave"].map((k) =>
              caps.quotas?.[k] ? (
                <span key={k} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-600">
                  {k}: <b>{caps.quotas[k].used}</b>/{caps.quotas[k].limit} ({caps.quotas[k].period})
                </span>
              ) : null,
            )}
          </div>
        )}
      </div>

      <Card className="p-5">
        <form onSubmit={createSession} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input className={inputCls} placeholder="Research name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={inputCls} placeholder="Client domain (e.g. acme.com)" value={domain} onChange={(e) => setDomain(e.target.value)} required />
          <select className={inputCls} value={market} onChange={(e) => setMarket(e.target.value)}>
            <option value="India-EN">India-EN</option>
            <option value="US-EN">US-EN</option>
            <option value="UK-EN">UK-EN</option>
            <option value="UAE-EN">UAE-EN</option>
          </select>
          <select className={inputCls} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Link to project (optional)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <Button type="submit" disabled={busy}>Start research</Button>
        </form>
        {sessions.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => setActiveId(s.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${s.id === activeId ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
              >
                {s.name} ({s.clientDomain})
              </button>
            ))}
          </div>
        )}
      </Card>

      {notice && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-800">{notice}</div>
      )}

      {detail && (
        <>
          <Card>
            <CardHeader
              title="8-Step Research Pipeline"
              subtitle={`Domain: ${detail.session.clientDomain} · Crawler: ${caps?.crawler?.crawl4ai ? "Crawl4AI + Node" : "Node built-in"}`}
            />
            <div className="divide-y divide-slate-100">
              {PROMPT_RESEARCH_STEPS.map((step) => {
                const src = detail.sources.find((s) => s.sourceKey === step.key);
                const avail = src?.availability ?? "available";
                const status = src?.status ?? "pending";
                return (
                  <div key={step.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-400">Step {step.step}</span>
                        <span className="text-sm font-semibold text-slate-900">{step.label}</span>
                        <Badge tone={status === "complete" ? "green" : status === "skipped" ? "amber" : status === "partial" ? "sky" : "slate"}>
                          {status}
                        </Badge>
                        {avail !== "available" && <Badge tone="red">{avail.replace(/_/g, " ")}</Badge>}
                      </div>
                      {src?.availabilityNote && <p className="mt-0.5 text-xs text-slate-500">{src.availabilityNote}</p>}
                      {src && (src.stats.itemsCollected > 0 || (src.stats.pagesCrawled ?? 0) > 0) && (
                        <p className="mt-0.5 text-xs text-slate-600">
                          Collected: <b>{src.stats.itemsCollected}</b>
                          {src.stats.pagesCrawled !== undefined && ` · Pages crawled: ${src.stats.pagesCrawled}`}
                          {(src.stats.failedUrls ?? 0) > 0 && ` · Failed URLs: ${src.stats.failedUrls}`}
                        </p>
                      )}
                    </div>
                    <Button
                      variant={status === "complete" ? "secondary" : "primary"}
                      onClick={() => runStep(step.step)}
                      disabled={busy}
                    >
                      <Play className="mr-1.5 h-3.5 w-3.5" /> {status === "complete" ? "Re-run" : "Run step"}
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <CardHeader title="Step 4: Import Sales Team Data" subtitle="Upload CSV/XLSX or paste CRM notes, objections, FAQs, and customer questions" />
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="space-y-2">
                <textarea
                  className={inputCls + " min-h-24 w-full"}
                  placeholder="Paste one customer question, objection, or sales note per line..."
                  value={salesText}
                  onChange={(e) => setSalesText(e.target.value)}
                />
                <Button onClick={importSalesNotes} disabled={busy || !salesText.trim()}>Add sales notes</Button>
              </div>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 p-6 text-center hover:border-indigo-400">
                <Upload className="h-6 w-6 text-slate-400" />
                <span className="mt-2 text-sm font-medium text-slate-700">Upload CSV or Excel (.xlsx)</span>
                <span className="mt-1 text-xs text-slate-500">Column 1: Question/Note · Column 2: Category (optional)</span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadSalesFile(f);
                  }}
                />
              </label>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={`Research Dataset (${researchItems.filter((i) => i.selected).length}/${researchItems.length} selected)`}
              subtitle="Step 5 Review & collected items across crawl, categories, seeds, sales, site search, and community"
              action={
                <Button onClick={generatePrompts} disabled={busy || researchItems.length === 0}>
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Generate AI Prompts
                </Button>
              }
            />
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {researchItems.slice(0, 100).map((item) => (
                <label key={item.id} className="flex cursor-pointer items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                  <input type="checkbox" checked={item.selected} onChange={() => toggleItem(item)} />
                  <Badge tone="slate">{item.kind.replace(/_/g, " ")}</Badge>
                  <span className="min-w-0 flex-1 truncate text-slate-800">{item.data.text}</span>
                  {item.data.url && (
                    <a
                      href={item.data.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="max-w-48 truncate text-xs text-indigo-600 hover:underline"
                      title={item.data.url}
                    >
                      {item.data.url}
                    </a>
                  )}
                  <span className="text-xs text-slate-400">{item.data.source}</span>
                </label>
              ))}
              {researchItems.length === 0 && (
                <p className="p-5 text-sm text-slate-500">Run Steps 1–4 above to populate the research dataset.</p>
              )}
            </div>
          </Card>

          {generatedPrompts.length > 0 && (
            <Card>
              <CardHeader
                title={`Generated AI Search Prompts (${generatedPrompts.filter((p) => p.selected).length} approved)`}
                subtitle="Select prompts to send into the existing OJAS Prompts workflow"
                action={
                  <div className="flex items-center gap-2">
                    <select className={inputCls} value={projectId || detail.session.projectId || ""} onChange={(e) => setProjectId(e.target.value)}>
                      <option value="">Select target project...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <Button onClick={() => sendToProject(projectId || detail.session.projectId || "")} disabled={busy || !(projectId || detail.session.projectId)}>
                      <Send className="mr-1.5 h-3.5 w-3.5" /> Send to Prompts
                    </Button>
                  </div>
                }
              />
              <div className="divide-y divide-slate-100">
                {generatedPrompts.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <input type="checkbox" checked={p.selected} onChange={() => toggleItem(p)} />
                    <Check className={`h-4 w-4 ${p.selected ? "text-emerald-600" : "text-slate-300"}`} />
                    <span className="min-w-0 flex-1 text-slate-900">{p.data.text}</span>
                    {p.data.url && (
                      <a
                        href={p.data.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-52 truncate text-xs text-indigo-600 hover:underline"
                        title={p.data.url}
                      >
                        {p.data.url}
                      </a>
                    )}
                    {p.data.intent && <Badge tone="indigo">{p.data.intent}</Badge>}
                    <span className="text-xs text-slate-400">{p.data.source}</span>
                  </label>
                ))}
              </div>
            </Card>
          )}

          {detail.failedUrls.length > 0 && (
            <Card>
              <CardHeader title="Failed / Skipped Crawl URLs" />
              <ul className="divide-y divide-slate-100 text-xs">
                {detail.failedUrls.map((f, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-5 py-2">
                    <span className="flex items-center gap-2 truncate text-slate-700">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> {f.url}
                    </span>
                    <span className="text-slate-500">{f.error}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

