"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Globe, MoreVertical } from "lucide-react";
import { Badge, Card, LinkButton, PageHeader, cx } from "@/components/ui";
import { InfoTip } from "@/components/info-tip";
import type { Rate } from "@/domain/analytics/stats";
import type { Project } from "@/domain/projects/types";

interface Summary {
  project: Project;
  score: number | null;
  visibility: Rate | null;
  change: number | null;
  changeReal: boolean;
  mentions: number;
  citations: number;
  citedPages: number;
  answers: number;
  mentionsChange: number | null;
  citationsChange: number | null;
  citedPagesChange: number | null;
  topCompetitor: { name: string; score: number } | null;
  lastCheckAt: string | null;
  collecting: boolean;
  byPlatform: { platform: string; score: number }[];
}

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—");

/** Small half-circle gauge like the reference: grey track, coloured arc for the score. */
function MiniGauge({ score }: { score: number | null }) {
  const v = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const r = 12;
  const p = (t: number) => `${16 + r * Math.cos(Math.PI * (1 - t))} ${16 - r * Math.sin(Math.PI * (1 - t))}`;
  const tone = score == null ? "" : score >= 50 ? "var(--color-emerald-600, #059669)" : score >= 25 ? "#f59e0b" : "#f43f5e";
  return (
    <svg width="32" height="18" viewBox="0 0 32 18" aria-hidden>
      <path d={`M ${p(0)} A ${r} ${r} 0 0 1 ${p(1)}`} stroke="#e2e8f0" strokeWidth="4" fill="none" strokeLinecap="round" />
      {v > 0 && <path d={`M ${p(0)} A ${r} ${r} 0 0 1 ${p(Math.max(v, 0.02))}`} stroke={tone} strokeWidth="4" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

/** Signed change under a number: green up, red down, grey when none. */
function Change({ value, suffix = "", muted }: { value: number | null; suffix?: string; muted?: boolean }) {
  if (value == null) return <span className="text-xs text-slate-400">no earlier check</span>;
  if (value === 0) return <span className="text-xs text-slate-400">0</span>;
  return (
    <span className={cx("text-xs font-medium", muted ? "text-slate-400" : value > 0 ? "text-emerald-600" : "text-rose-600")}>
      {value > 0 ? "+" : ""}
      {value}
      {suffix}
    </span>
  );
}

function Metric({ label, children, info }: { label: string; children: React.ReactNode; info?: { what: string; how: string; use: string } }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-sm text-slate-700">
        {label}
        {info && <InfoTip brief={info} />}
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

const Big = ({ children, none }: { children: React.ReactNode; none?: boolean }) => (
  <span className={cx("tabular text-xl font-semibold", none ? "text-base font-normal text-slate-400" : "text-indigo-700")}>{children}</span>
);

function RowMenu({ s, onRun, onPause }: { s: Summary; onRun: () => void; onPause: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const item = "block w-full px-3 py-2 text-left text-sm hover:bg-slate-50";
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Project actions" aria-expanded={open} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" onClick={() => setOpen((o) => !o)}>
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <Link role="menuitem" className={item} href={`/projects/${s.project.id}`}>Open dashboard</Link>
          <button role="menuitem" type="button" className={item} disabled={s.collecting} onClick={() => (setOpen(false), onRun())}>
            {s.collecting ? "Check running…" : "Run check now"}
          </button>
          {s.project.schedule !== "off" && (
            <button role="menuitem" type="button" className={item} onClick={() => (setOpen(false), onPause())}>
              {s.project.paused ? "Resume schedule" : "Pause schedule"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProjectsPage() {
  const [list, setList] = useState<Summary[] | null>(null);
  const [q, setQ] = useState("");
  const load = useCallback(
    () =>
      fetch("/api/projects/summary", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then(setList)
        .catch(() => setList([])),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const busy = list?.some((s) => s.collecting);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  async function run(id: string) {
    await fetch(`/api/projects/${id}/checks`, { method: "POST" });
    load();
  }
  async function pause(p: Project) {
    await fetch(`/api/projects/${p.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ paused: !p.paused }) });
    load();
  }

  const shown = (list ?? []).filter((s) => {
    const t = q.trim().toLowerCase();
    const c = s.project.brands.find((b) => b.role === "client");
    return !t || [s.project.name, c?.name, c?.domain, s.project.keyword].some((x) => x?.toLowerCase().includes(t));
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="My projects"
        description="Each project tracks one brand in AI answers. Numbers are from the latest check; the small figure under each is the change since the check before."
        actions={<LinkButton href="/projects/new">New project</LinkButton>}
      />
      {list && list.length > 3 && (
        <input aria-label="Search projects" className="h-9 w-full max-w-sm rounded-lg border border-slate-300 px-3 text-sm" placeholder="Search by name, brand, domain or keyword" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {list === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : list.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-600">
          No projects yet. <Link className="font-medium text-indigo-600" href="/projects/new">Create the first one</Link>.
        </Card>
      ) : (
        <div className="space-y-4">
          {shown.map((s) => {
            const p = s.project;
            const client = p.brands.find((b) => b.role === "client");
            const none = s.score == null;
            return (
              <Card key={p.id} className="transition hover:border-indigo-200 hover:shadow-md">
                <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
                  <Globe className="h-4 w-4 shrink-0 text-indigo-500" />
                  <Link href={`/projects/${p.id}`} className="truncate font-semibold text-indigo-700 hover:underline">
                    {p.name}
                  </Link>
                  <span className="truncate text-sm text-slate-500">{client?.domain}</span>
                  {p.keyword && <Badge>{p.keyword}</Badge>}
                  {p.paused && <Badge tone="amber">Paused</Badge>}
                  {s.collecting && <Badge tone="sky">Collecting…</Badge>}
                  <span className="ml-auto" />
                  <RowMenu s={s} onRun={() => run(p.id)} onPause={() => pause(p)} />
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-4 sm:grid-cols-3 lg:grid-cols-7">
                  <Metric label="AI Visibility" info={{ what: "Share of AI answers that name the brand, out of 100.", how: "Answers naming the brand ÷ all answers in the latest check.", use: "The headline number. A grey change means it is within noise." }}>
                    <div className="flex items-center gap-2">
                      <Big none={none}>{none ? "n/a" : s.score}</Big>
                      <MiniGauge score={s.score} />
                    </div>
                    <Change value={s.change} muted={!s.changeReal} />
                  </Metric>
                  <Metric label="Mentions">
                    <Big none={none}>{none ? "n/a" : s.mentions}</Big>
                    <div>
                      <Change value={none ? null : s.mentionsChange} />
                    </div>
                  </Metric>
                  <Metric label="Citations">
                    <Big none={none}>{none ? "n/a" : s.citations}</Big>
                    <div>
                      <Change value={none ? null : s.citationsChange} />
                    </div>
                  </Metric>
                  <Metric label="Cited pages">
                    <Big none={none}>{none ? "n/a" : s.citedPages}</Big>
                    <div>
                      <Change value={none ? null : s.citedPagesChange} />
                    </div>
                  </Metric>
                  <Metric label="Top competitor">
                    {s.topCompetitor ? (
                      <>
                        <div className="truncate text-sm font-semibold text-slate-900">{s.topCompetitor.name}</div>
                        <div className="text-xs text-slate-500">{s.topCompetitor.score} visibility</div>
                      </>
                    ) : (
                      <Big none>n/a</Big>
                    )}
                  </Metric>
                  <Metric label="Best platform">
                    {s.byPlatform.length ? (
                      <>
                        <div className="truncate text-sm font-semibold text-slate-900">{s.byPlatform[0].platform}</div>
                        <div className="text-xs text-slate-500">{s.byPlatform[0].score} visibility</div>
                      </>
                    ) : (
                      <Big none>n/a</Big>
                    )}
                  </Metric>
                  <Metric label="Checks">
                    {p.checks ? (
                      <>
                        <Big>{p.checks}</Big>
                        <div className="text-xs text-slate-500">last {day(s.lastCheckAt)} · {s.answers} answers</div>
                      </>
                    ) : (
                      <button type="button" onClick={() => run(p.id)} className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700">
                        Run first check
                      </button>
                    )}
                  </Metric>
                </div>
              </Card>
            );
          })}
          {shown.length === 0 && <p className="text-sm text-slate-500">No project matches “{q}”.</p>}
        </div>
      )}
    </div>
  );
}
