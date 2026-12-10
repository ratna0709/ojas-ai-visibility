"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { OwnPromptsEditor, type OwnPrompt } from "@/components/own-prompts-editor";
import { VisibilityDashboard, type DashboardData } from "@/components/visibility";
import { BRIEFS } from "@/components/briefs";
import { Badge, Button, Card, CardHeader, inputCls, PageHeader, pct } from "@/components/ui";
import { MAX_PROMPTS, slotsFor } from "@/domain/prompts/prompt-set";
import { clearlyDifferent, type Rate } from "@/domain/analytics/stats";
import type { Project } from "@/domain/projects/types";
import type { Run } from "@/domain/types";

interface TrendPoint {
  runId: string;
  checkNo: number;
  at: string;
  trigger?: string;
  checks?: number;
  answers?: number;
  brands: { name: string; isClient: boolean; visibility: Rate; avgPosition: number | null; shareOfVoice: number; recommendationRate: number | null; netSentiment: number | null }[];
}

const COLORS = ["#4f46e5", "#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#64748b", "#ec4899"];
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [checks, setChecks] = useState<Run[]>([]);
  const [perCheck, setPerCheck] = useState<TrendPoint[]>([]);
  const [rolling, setRolling] = useState<TrendPoint[]>([]);
  const [windowSize, setWindowSize] = useState(4);
  const [view, setView] = useState<"check" | "rolling">("check");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [own, setOwn] = useState<OwnPrompt[] | null>(null); // null = not edited
  const [saving, setSaving] = useState(false);
  const [dash, setDash] = useState<DashboardData | null>(null);

  const load = useCallback(async () => {
    const [p, c, t] = await Promise.all([
      fetch(`/api/projects/${id}`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/projects/${id}/checks`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/projects/${id}/trends`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/projects/${id}/dashboard`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((x) => setDash(x))
        .catch(() => setDash(null)),
    ]);
    setProject(p.error ? null : p);
    setChecks(Array.isArray(c) ? c : []);
    setPerCheck(t.points ?? []);
    setRolling(t.rolling ?? []);
    setWindowSize(t.window ?? 4);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);
  const collecting = checks.some((c) => c.status === "collecting");
  useEffect(() => {
    if (!collecting) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [collecting, load]);

  async function runNow() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/projects/${id}/checks`, { method: "POST" });
    if (!res.ok) setError((await res.json()).error ?? "Could not start a check");
    await load();
    setBusy(false);
  }
  async function saveOwn() {
    if (!own) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/projects/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ customPrompts: own }) });
    if (!res.ok) setError((await res.json()).error ?? "Could not save prompts");
    else setOwn(null);
    await load();
    setSaving(false);
  }
  async function togglePause() {
    await fetch(`/api/projects/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ paused: !project?.paused }) });
    await load();
  }

  if (!project) return <p className="text-sm text-slate-500">Loading…</p>;
  const client = project.brands.find((b) => b.role === "client")!;
  const points = view === "rolling" ? rolling : perCheck;
  const chart = points.map((p) => ({ name: `#${p.checkNo} ${day(p.at)}`, ...Object.fromEntries(p.brands.map((b) => [b.name, +(b.visibility.value * 100).toFixed(1)])) }));
  const generatedCount = project.keyword ? 25 : slotsFor(project.topics).length;
  const ownList = own ?? project.customPrompts ?? [];
  const last = points.at(-1);
  // Rolling scores share answers with their neighbours: compare with the window before, which shares none.
  const prev = view === "rolling" ? (points.length > windowSize ? points.at(-1 - windowSize) : undefined) : points.at(-2);
  const viewToggle = perCheck.length > 1 && (
    <select aria-label="Score view" className={inputCls + " w-56"} value={view} onChange={(e) => setView(e.target.value as "check" | "rolling")}>
      <option value="check">Each check on its own</option>
      <option value="rolling">Last {windowSize} checks combined</option>
    </select>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<Link href="/projects">Projects</Link>}
        title={project.name}
        description={`${client.name} · ${project.market} · ${project.keyword ? `keyword “${project.keyword}”` : `${project.topics.length} topics`} · ${project.platforms.length} platforms · ${project.paused ? "paused" : project.schedule === "off" ? "manual checks" : `${project.schedule} checks`}${project.nextCheckAt && !project.paused ? `, next ${new Date(project.nextCheckAt).toLocaleString()}` : ""}`}
        actions={
          <div className="flex gap-2">
            {project.schedule !== "off" && (
              <Button variant="secondary" onClick={togglePause}>
                {project.paused ? "Resume schedule" : "Pause schedule"}
              </Button>
            )}
            <Button onClick={runNow} disabled={busy || collecting}>
              {collecting ? "Check running…" : busy ? "Starting…" : "Run check now"}
            </Button>
          </div>
        }
      />
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {dash && <VisibilityDashboard data={dash} clientName={client.name} />}

      <Card>
        <CardHeader
          title="Visibility over time"
          info={BRIEFS.trend}
          subtitle={view === "rolling" ? `Share of answers naming each brand, each point combining up to ${windowSize} checks. More answers per point, so steadier lines and narrower ranges.` : "Share of answers naming each brand, per completed check. Every check uses fresh wording for the same questions."}
          action={viewToggle}
        />
        <div className="h-72 p-4">
          {chart.length ? (
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ right: 12 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis unit="%" tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {project.brands.map((b, i) => (
                  <Line key={b.name} type="monotone" dataKey={b.name} stroke={COLORS[i % COLORS.length]} strokeWidth={b.role === "client" ? 3 : 1.5} dot />
                ))}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="grid h-full place-items-center text-sm text-slate-500">The chart appears after the first check completes.</p>
          )}
        </div>
      </Card>

      {last && (
        <Card>
          <CardHeader
            title={view === "rolling" ? `Last ${last.checks ?? 1} checks combined (to #${last.checkNo})${prev ? ` vs the ${prev.checks} before` : ""}` : `Latest check (#${last.checkNo})${prev ? ` vs #${prev.checkNo}` : ""}`}
            subtitle={`${last.answers ?? ""} answers. A change is marked real only when the two 95% ranges do not overlap; otherwise it may be noise.${view === "check" && perCheck.length > 1 ? " Combine checks (top right of the chart) for narrower ranges." : ""}`}
          />
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Brand</th>
                <th className="px-5 py-2 font-medium">Visibility</th>
                <th className="px-5 py-2 font-medium">Change</th>
                <th className="px-5 py-2 font-medium">Avg position</th>
                <th className="px-5 py-2 font-medium">Share of voice</th>
                <th className="px-5 py-2 font-medium">Recommended</th>
                <th className="px-5 py-2 font-medium">Sentiment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {last.brands.map((b) => {
                const before = prev?.brands.find((x) => x.name === b.name);
                const delta = before ? b.visibility.value - before.visibility.value : null;
                const real = before ? clearlyDifferent(b.visibility, before.visibility) : false;
                return (
                  <tr key={b.name} className={b.isClient ? "bg-indigo-50/50" : undefined}>
                    <td className="px-5 py-2.5 font-medium">{b.name}</td>
                    <td className="tabular px-5 py-2.5">
                      {pct(b.visibility.value)} <span className="text-xs text-slate-400">({pct(b.visibility.low)}–{pct(b.visibility.high)})</span>
                    </td>
                    <td className="tabular px-5 py-2.5">
                      {delta === null ? "—" : (
                        <>
                          {delta >= 0 ? "+" : ""}
                          {(delta * 100).toFixed(0)} pts {real ? <Badge tone={delta > 0 ? "green" : "red"}>real</Badge> : <span className="text-xs text-slate-400">within noise</span>}
                        </>
                      )}
                    </td>
                    <td className="tabular px-5 py-2.5">{b.avgPosition?.toFixed(1) ?? "—"}</td>
                    <td className="tabular px-5 py-2.5">{pct(b.shareOfVoice)}</td>
                    <td className="tabular px-5 py-2.5">{b.recommendationRate === null ? "—" : pct(b.recommendationRate)}</td>
                    <td className="tabular px-5 py-2.5">{b.netSentiment === null ? "—" : (b.netSentiment > 0 ? "+" : "") + b.netSentiment}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Prompt set"
          subtitle={`${generatedCount} generated from ${project.topics.length} topics (fresh wording each check) + ${ownList.length} own prompts (asked word for word) = ${generatedCount + ownList.length} of ${MAX_PROMPTS}. Changes apply from the next check.`}
          action={
            own && (
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setOwn(null)}>
                  Cancel
                </Button>
                <Button onClick={saveOwn} disabled={saving}>
                  {saving ? "Saving…" : "Save prompts"}
                </Button>
              </div>
            )
          }
        />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap gap-2">
            {project.topics.map((t) => (
              <Badge key={t.name} tone="indigo">
                {t.name}: {t.keywords.join(", ")}
              </Badge>
            ))}
          </div>
          <OwnPromptsEditor value={ownList} onChange={setOwn} brands={project.brands} room={MAX_PROMPTS - generatedCount - ownList.length} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Checks" subtitle="Open a check for its full results, sources, opportunities and export." />
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-5 py-2 font-medium">Check</th>
              <th className="px-5 py-2 font-medium">Started</th>
              <th className="px-5 py-2 font-medium">Trigger</th>
              <th className="px-5 py-2 font-medium">Prompts</th>
              <th className="px-5 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {checks.map((c) => (
              <tr key={c.id}>
                <td className="px-5 py-2.5 font-medium">
                  <Link className="text-indigo-700 hover:underline" href={`/research/${c.id}`}>#{c.checkNo}</Link>
                </td>
                <td className="px-5 py-2.5 text-slate-600">{new Date(c.createdAt).toLocaleString()}</td>
                <td className="px-5 py-2.5">{c.trigger === "schedule" ? "Scheduled" : "Manual"}</td>
                <td className="tabular px-5 py-2.5">{c.prompts.length}</td>
                <td className="px-5 py-2.5">
                  <Badge tone={c.status === "complete" ? "green" : c.status === "collecting" ? "sky" : "slate"}>{c.status}</Badge>
                </td>
              </tr>
            ))}
            {!checks.length && (
              <tr>
                <td colSpan={5} className="px-5 py-6 text-center text-slate-500">No checks yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
