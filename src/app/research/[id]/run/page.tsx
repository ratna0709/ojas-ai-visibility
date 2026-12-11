"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardPaste, Copy, ExternalLink, Loader2, Play, RotateCcw, Users } from "lucide-react";
import { BulkCapture } from "@/components/bulk-capture";
import { Badge, Button, Card, CardHeader, cx } from "@/components/ui";
import { domainOf, parseCitations } from "@/domain/classification/classify";
import { useStore } from "@/client/store";
import { PLATFORM_INFO, askUrl } from "@/domain/platforms";
import { MANUAL_PLATFORMS, type Platform, type PlatformProgress } from "@/domain/types";

const AUTO_META = Object.fromEntries(
  Object.entries(PLATFORM_INFO)
    .filter(([, i]) => i.how === "live")
    .map(([p, i]) => [p, { via: i.via ?? p, per: 1 }]),
) as Partial<Record<Platform, { via: string; per: number }>>;

interface ProgressPayload {
  status: string;
  platforms: PlatformProgress[];
  capturedKeys: string[];
  failures: Record<string, string>;
  queue: { activeRuns: number; queuedOtherRuns: number; runningForRun: number; workers: number; waitingForQuota?: number; quotaResumesAt?: string | null };
}

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { getRun, updateRun, refreshRun } = useStore();
  const run = getRun(id)!;
  const done = run.status === "complete";
  const auto = run.setup.platforms.filter((p) => !MANUAL_PLATFORMS.includes(p));
  const manual = run.setup.platforms.filter((p) => MANUAL_PLATFORMS.includes(p));
  const total = (p: Platform) => run.prompts.length * (p === "Gemini" ? (run.geminiRepeats ?? 1) : (AUTO_META[p]?.per ?? 1));

  const [prog, setProg] = useState<ProgressPayload | null>(null);
  const [active, setActive] = useState<{ platform: Platform; promptId: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const running = run.status === "collecting";
  const load = useCallback(async () => {
    const res = await fetch(`/api/runs/${run.id}/progress`, { cache: "no-store" });
    if (res.ok) setProg(await res.json());
  }, [run.id]);

  // Poll the server while collecting. Work continues on the server even if this tab closes.
  useEffect(() => {
    load();
    if (!running) return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [running, load]);

  const byPlatform = (p: Platform) => prog?.platforms.find((x) => x.platform === p);
  const captured = useMemo(() => new Set(prog?.capturedKeys ?? []), [prog]);
  const autoCount = (p: Platform) => (done ? total(p) : byPlatform(p)?.done ?? 0);
  const autoFailed = (p: Platform) => byPlatform(p)?.failed ?? 0;
  const autoDone = (p: Platform) => done || autoCount(p) >= total(p);
  const manualCount = (p: Platform) => (done ? run.prompts.length : run.prompts.filter((q) => captured.has(`${p}|${q.id}`)).length);
  const allDone = auto.every(autoDone) && manual.every((p) => manualCount(p) === run.prompts.length);
  const anyFailed = auto.some((p) => autoFailed(p) > 0);
  const parsed = useMemo(() => parseCitations(paste), [paste]);

  async function post(url: string, body?: object) {
    setError(null);
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Request failed (${res.status})`);
    return res.json();
  }

  async function startCollection() {
    try {
      await post(`/api/runs/${run.id}/collect`);
      await refreshRun(run.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveCapture(askNext = false) {
    if (!active) return;
    // Open the next prompt now, inside the click: browsers block tabs opened after an await.
    if (askNext) {
      const done = new Set(captured).add(`${active.platform}|${active.promptId}`);
      const next = run.prompts.find((q) => !done.has(`${active.platform}|${q.id}`));
      const url = next && askUrl(active.platform, next.text);
      if (url) window.open(url, "_blank", "noopener");
    }
    setSaving(true);
    try {
      await post(`/api/runs/${run.id}/captures`, { platform: active.platform, promptId: active.promptId, text: paste });
      const now = new Set(captured).add(`${active.platform}|${active.promptId}`);
      const rest = run.prompts.find((q) => !now.has(`${active.platform}|${q.id}`));
      setActive(rest ? { platform: active.platform, promptId: rest.id } : null);
      setPaste("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function fillDemoCaptures() {
    try {
      await post(`/api/runs/${run.id}/captures`, { demo: true });
      setActive(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const activePrompt = active && run.prompts.find((q) => q.id === active.promptId);

  return (
    <div className="space-y-6">
      {!done && run.status === "prompts-approved" && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm font-semibold">Ready to collect</div>
            <p className="text-sm text-slate-600">
              Automatic platforms run as jobs on the shared server queue, within each provider limit. Capture ChatGPT and Perplexity while they run. You can close this tab.
            </p>
          </div>
          <Button onClick={startCollection}>
            <Play className="h-4 w-4" /> Start collection
          </Button>
        </Card>
      )}

      {error && (
        <p className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4" /> {error}
        </p>
      )}

      {running && prog && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Users className="h-3.5 w-3.5" />
          Shared queue: {prog.queue.activeRuns} run{prog.queue.activeRuns === 1 ? "" : "s"} collecting, {prog.queue.runningForRun} of your jobs running now. Runs take turns job by job, so
          nobody waits for another run to finish.
        </p>
      )}
      {prog?.queue.waitingForQuota ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {prog.queue.waitingForQuota} requests are waiting for the free quota to reset
          {prog.queue.quotaResumesAt ? ` (${new Date(prog.queue.quotaResumesAt).toLocaleString()})` : ""}. They continue on their own; nothing is sent as paid usage.
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {auto.map((p) => {
          const n = autoCount(p);
          const ok = autoDone(p);
          const failed = autoFailed(p);
          return (
            <Card key={p} className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold">{p}</div>
                {ok ? (
                  <Badge tone="green">
                    <CheckCircle2 className="h-3 w-3" /> Done
                  </Badge>
                ) : running ? (
                  <Badge tone="sky">
                    <Loader2 className="h-3 w-3 animate-spin" /> Running
                  </Badge>
                ) : (
                  <Badge>Queued</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">{AUTO_META[p]?.via}</p>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(n / total(p)) * 100}%` }} />
              </div>
              <p className="tabular mt-2 text-xs text-slate-500">
                {n} / {total(p)} answers
                {failed > 0 && <span className="ml-2 text-red-600">{failed} failed</span>}
              </p>
            </Card>
          );
        })}
        {manual.map((p) => {
          const n = manualCount(p);
          return (
            <Card key={p} className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold">{p}</div>
                {n === run.prompts.length ? (
                  <Badge tone="green">
                    <CheckCircle2 className="h-3 w-3" /> Done
                  </Badge>
                ) : (
                  <Badge tone="amber">Needs person</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">Free website · one-click capture</p>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${(n / run.prompts.length) * 100}%` }} />
              </div>
              <p className="tabular mt-2 text-xs text-slate-500">
                {n} / {run.prompts.length} captured
              </p>
            </Card>
          );
        })}
      </div>

      {!done && run.status !== "draft" && manual.length > 0 && <BulkCapture run={run} platforms={manual} onSaved={load} />}

      {!done && run.status !== "draft" && manual.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Manual capture queue"
              subtitle="Copy the prompt, run it in a fresh chat with web search on, then capture the answer."
              action={
                run.isDemo ? (
                  <Button variant="secondary" onClick={fillDemoCaptures}>
                    Use demo answers
                  </Button>
                ) : undefined
              }
            />
            <ul className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
              {manual.flatMap((p) =>
                run.prompts.map((q) => {
                  const key = `${p}|${q.id}`;
                  const isActive = active?.platform === p && active.promptId === q.id;
                  return (
                    <li key={key} className={cx("flex items-center gap-3 px-5 py-2.5", isActive && "bg-indigo-50")}>
                      <span className="w-20 shrink-0 text-xs font-medium text-slate-500">{p}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{q.text}</span>
                      {captured.has(key) ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => setActive({ platform: p, promptId: q.id })}>
                          Capture
                        </Button>
                      )}
                    </li>
                  );
                }),
              )}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Capture answer" subtitle={activePrompt ? `${active!.platform} · ${activePrompt.id} · ${activePrompt.intent}` : "Pick a prompt from the queue"} />
            {activePrompt ? (
              <div className="space-y-4 p-5">
                <div className="rounded-lg bg-slate-50 p-3 text-sm">{activePrompt.text}</div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(activePrompt.text).catch(() => {})}>
                    <Copy className="h-4 w-4" /> Copy prompt
                  </Button>
                  <a className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700" href={askUrl(active!.platform, activePrompt.text) ?? "#"} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Ask in {active!.platform}
                  </a>
                </div>
                <label className="block">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <ClipboardPaste className="h-4 w-4" /> Paste the answer with its sources
                  </span>
                  <textarea
                    id="capture-paste"
                    className="mt-1.5 h-36 w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    value={paste}
                    onChange={(e) => setPaste(e.target.value)}
                    placeholder="Paste here. Markdown links, bare URLs and numbered source lists are detected."
                  />
                </label>
                <div>
                  <p className="text-xs font-medium text-slate-500">{parsed.length} sources detected</p>
                  <ul className="mt-1 space-y-1">
                    {parsed.slice(0, 8).map((u, i) => (
                      <li key={u} className="flex gap-2 text-xs">
                        <span className="text-slate-400">{i + 1}.</span>
                        <span className="font-medium">{domainOf(u)}</span>
                        <span className="truncate text-slate-500">{u}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => saveCapture()} disabled={!paste.trim() || saving}>
                    {saving ? "Saving…" : "Save and next"}
                  </Button>
                  <Button variant="secondary" onClick={() => saveCapture(true)} disabled={!paste.trim() || saving} title="Saves this answer and opens the next prompt, already typed in">
                    Save and ask next
                  </Button>
                </div>
              </div>
            ) : (
              <p className="p-5 text-sm text-slate-500">Select “Capture” on any prompt in the queue.</p>
            )}
          </Card>
        </div>
      )}

      {!done && running && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-sm text-slate-600">
            {allDone ? "All answers collected. Classification, page checks and scoring run next." : anyFailed ? "Some jobs failed after 3 tries." : "Waiting for all platforms to finish."}
          </p>
          {anyFailed && (
            <Button variant="secondary" onClick={() => post(`/api/runs/${run.id}/collect?retry=1`).then(load).catch((e) => setError(e.message))}>
              <RotateCcw className="h-4 w-4" /> Retry failed
            </Button>
          )}
          {!allDone && auto.every(autoDone) && (
            <Button
              variant="secondary"
              title="Analyse with the answers collected so far; paste-in prompts without an answer are left out"
              onClick={async () => {
                await updateRun(run.id, { status: "complete" });
                router.push(`/research/${run.id}/results`);
              }}
            >
              Skip remaining paste-ins and analyse
            </Button>
          )}
          <Button
            disabled={!allDone}
            onClick={async () => {
              await updateRun(run.id, { status: "complete" });
              router.push(`/research/${run.id}/results`);
            }}
          >
            Analyse results
          </Button>
        </Card>
      )}

      {done && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-sm text-slate-600">Collection complete for all {run.setup.platforms.length} platforms.</p>
          <Button onClick={() => router.push(`/research/${run.id}/results`)}>View results</Button>
        </Card>
      )}
    </div>
  );
}
