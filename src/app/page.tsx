"use client";

import Link from "next/link";
import { ArrowRight, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, LinkButton } from "@/components/ui";
import { OjasBackdrop } from "@/components/ojas-backdrop";
import { useStore } from "@/client/store";
import type { RunStatus } from "@/domain/types";

const STATUS: Record<RunStatus, { label: string; tone: "slate" | "amber" | "sky" | "green"; next: string }> = {
  draft: { label: "Prompts to review", tone: "amber", next: "prompts" },
  "prompts-approved": { label: "Ready to collect", tone: "sky", next: "run" },
  collecting: { label: "Collecting", tone: "sky", next: "run" },
  complete: { label: "Complete", tone: "green", next: "results" },
};

const PLATFORM_ICONS: { name: string; bg: string; icon: React.ReactNode }[] = [
  {
    name: "Gemini",
    bg: "bg-indigo-50 ring-1 ring-indigo-100",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
        <defs>
          <linearGradient id="gemini-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1C7DFB" />
            <stop offset="50%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#E11D48" />
          </linearGradient>
        </defs>
        <path
          fill="url(#gemini-grad)"
          d="M12 1C12 7.075 7.075 12 1 12c6.075 0 11 4.925 11 11 0-6.075 4.925-11 11-11-6.075 0-11-4.925-11-11Z"
        />
      </svg>
    ),
  },
  {
    name: "Google AI Overview",
    bg: "bg-amber-50 ring-1 ring-amber-100",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
        <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" />
        <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2H3v2.6C4.6 19.8 8 22 12 22z" />
        <path fill="#FBBC05" d="M6.3 13.9c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9V7.5H3C2.4 8.8 2 10.4 2 12s.4 3.2 1 4.5l3.3-2.6z" />
        <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8 2 4.6 4.2 3 7.5l3.3 2.6c.8-2.4 3.1-4.2 5.7-4.2z" />
      </svg>
    ),
  },
  {
    name: "ChatGPT",
    bg: "bg-[#10A37F]/10 text-[#10A37F] ring-1 ring-[#10A37F]/20",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
        <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5Z" />
      </svg>
    ),
  },
  {
    name: "Perplexity",
    bg: "bg-[#20808D]/10 text-[#20808D] ring-1 ring-[#20808D]/20",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2v20M5 6.5l7 5.5 7-5.5M5 17.5l7-5.5 7 5.5" />
        <path d="M5 6.5v11h4.5M19 6.5v11h-4.5M8.5 2.5L12 6l3.5-3.5" />
      </svg>
    ),
  },
  {
    name: "OpenAI gpt-oss",
    bg: "bg-slate-100 text-slate-800 ring-1 ring-slate-200",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
        <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5Z" />
      </svg>
    ),
  },
];

export default function Home() {
  const { runs, ready, deleteRun } = useStore();
  const live = runs.filter((r) => !r.isDemo);
  const done = live.filter((r) => r.status === "complete");
  const platforms = new Set(live.flatMap((r) => r.setup.platforms)).size;
  const promptsDone = done.reduce((s, r) => s + r.prompts.length, 0);
  const recent = [...live].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];

  return (
    <div className="space-y-6">
      {/* Hero Banner with Compass & Flowing Wave Backdrop */}
      <section className="relative overflow-hidden rounded-3xl border border-white/85 bg-gradient-to-br from-white/85 via-[#f2f9fb]/90 to-[#e3f2f7]/90 p-7 shadow-[0_10px_40px_-12px_rgba(20,62,80,0.1)] backdrop-blur-xl sm:p-10">
        <OjasBackdrop className="absolute -right-12 top-1/2 h-[340px] w-[620px] -translate-y-1/2 opacity-90" />

        <div className="relative z-10 max-w-xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#cde6ee] bg-white/80 px-3 py-1 text-xs font-semibold text-[#2b7a91] shadow-xs">
            <Sparkles className="h-3.5 w-3.5" />
            AI Visibility Intelligence
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Welcome Back!
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
            Let&apos;s explore your brand&apos;s visibility across the AI search universe.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <LinkButton href="/research/new" className="h-11 px-6 text-sm font-semibold">
              Start New Analysis
              <ArrowRight className="h-4 w-4" />
            </LinkButton>
            {recent && (
              <LinkButton
                variant="secondary"
                href={`/research/${recent.id}/${STATUS[recent.status].next}`}
                className="h-11 px-5 text-sm"
              >
                Open Latest Run
              </LinkButton>
            )}
          </div>
        </div>
      </section>

      {/* 4 KPI Summary Cards matching reference */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Analyses</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular text-2xl font-bold text-slate-900">{live.length}</span>
            <span className="text-xs font-semibold text-emerald-600">
              {done.length} completed
            </span>
          </div>
          {/* Mini area sparkline */}
          <svg viewBox="0 0 160 36" className="mt-3 h-9 w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="kpi-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2b7a91" stopOpacity="0.28" />
                <stop offset="1" stopColor="#2b7a91" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 30 Q25 26 48 20 T96 16 T160 6 L160 36 L0 36 Z"
              fill="url(#kpi-area)"
            />
            <path
              d="M0 30 Q25 26 48 20 T96 16 T160 6"
              fill="none"
              stroke="#2b7a91"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">AI Platforms Tracked</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular text-2xl font-bold text-slate-900">{platforms || 6}</span>
            <span className="text-xs text-slate-500">across checks</span>
          </div>
          <div className="mt-4 flex items-center gap-1.5">
            {PLATFORM_ICONS.map((p) => (
              <span
                key={p.name}
                title={p.name}
                aria-label={p.name}
                className={`grid h-7 w-7 place-items-center rounded-full ${p.bg}`}
              >
                {p.icon}
              </span>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-slate-500">Prompts Analysed</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular text-2xl font-bold text-slate-900">{promptsDone}</span>
            <span className="text-xs font-semibold text-emerald-600">real intent</span>
          </div>
          {/* Mini bar sparkline */}
          <div className="mt-4 flex h-7 items-end gap-1.5">
            {[28, 42, 36, 55, 68, 82, 100].map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className="flex-1 rounded-t bg-gradient-to-t from-[#2b7a91] to-[#68b3c8] opacity-85"
              />
            ))}
          </div>
        </Card>

        <Card className="flex items-center justify-between p-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Reports Ready</p>
            <p className="tabular mt-1.5 text-2xl font-bold text-slate-900">{done.length}</p>
            <p className="mt-1 text-xs text-slate-500">Excel &amp; pitch deck</p>
          </div>
          <div className="relative grid h-14 w-14 place-items-center">
            <svg viewBox="0 0 48 48" className="h-14 w-14 -rotate-90">
              <circle cx="24" cy="24" r="18" fill="none" stroke="#e2eef2" strokeWidth="5" />
              <circle
                cx="24"
                cy="24"
                r="18"
                fill="none"
                stroke="#2b7a91"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="113"
                strokeDashoffset={live.length > 0 ? Math.max(18, 113 - (done.length / live.length) * 113) : 40}
              />
            </svg>
          </div>
        </Card>
      </div>

      {/* All Analyses List */}
      <Card>
        <div className="flex items-center justify-between border-b border-slate-100/90 px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">All analyses</h2>
            <p className="text-xs text-slate-500">Open any run to inspect visibility, citations, and action plans.</p>
          </div>
          <LinkButton variant="secondary" href="/research/new" className="h-8 px-3.5 text-xs">
            + New analysis
          </LinkButton>
        </div>
        {!ready ? (
          <div className="h-28 animate-pulse" />
        ) : live.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No analyses yet. Click <strong className="text-[#2b7a91]">Start New Analysis</strong> above to run your first check.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100/90">
            {live.map((r) => {
              const s = STATUS[r.status];
              const client = r.setup.brands.find((b) => b.role === "client");
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-4 px-6 py-4 transition-colors hover:bg-white/60">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        href={`/research/${r.id}/${s.next}`}
                        className="font-semibold text-slate-900 hover:text-[#2b7a91]"
                      >
                        {r.setup.name}
                      </Link>
                      {r.isDemo && <Badge tone="amber">Demo data</Badge>}
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {r.setup.keywords.join(" · ")} — {r.setup.market}
                      {client ? ` — client ${client.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!r.isDemo && (
                      <Button variant="ghost" aria-label="Delete run" onClick={() => deleteRun(r.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    <LinkButton variant="secondary" href={`/research/${r.id}/${s.next}`}>
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </LinkButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
