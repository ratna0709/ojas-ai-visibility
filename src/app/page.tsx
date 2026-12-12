"use client";

import Link from "next/link";
import { ArrowRight, PlusCircle, Trash2 } from "lucide-react";
import { Badge, Button, Card, LinkButton, PageHeader, Stat } from "@/components/ui";
import { useStore } from "@/client/store";
import type { RunStatus } from "@/domain/types";

const STATUS: Record<RunStatus, { label: string; tone: "slate" | "amber" | "sky" | "green"; next: string }> = {
  draft: { label: "Prompts to review", tone: "amber", next: "prompts" },
  "prompts-approved": { label: "Ready to collect", tone: "sky", next: "run" },
  collecting: { label: "Collecting", tone: "sky", next: "run" },
  complete: { label: "Complete", tone: "green", next: "results" },
};

export default function Home() {
  const { runs, ready, deleteRun } = useStore();
  const live = runs.filter((r) => !r.isDemo);
  const done = live.filter((r) => r.status === "complete");
  const platforms = new Set(live.flatMap((r) => r.setup.platforms)).size;
  const promptsDone = done.reduce((s, r) => s + r.prompts.length, 0);
  const recent = [...live].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Explore your AI universe"
        description="Discover where AI platforms find your brand, which sources they trust, and where your competitors are getting visibility."
        actions={
          <LinkButton href="/research/new">
            <PlusCircle className="h-4 w-4" /> New analysis
          </LinkButton>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Analyses" value={live.length} hint={`${done.length} completed`} />
            <Stat label="AI platforms" value={platforms} hint="Across your checks" />
            <Stat label="Prompts analysed" value={promptsDone} hint="In completed checks" />
            <Stat label="Reports ready" value={done.length} hint="Excel and PDF export" />
          </div>
          <Card>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <span className="text-sm font-semibold">Recent analysis</span>
              {recent && <Badge tone={STATUS[recent.status].tone}>{STATUS[recent.status].label}</Badge>}
            </div>
            {recent ? (
              <Link href={`/research/${recent.id}/${STATUS[recent.status].next}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                <span className="truncate">{recent.setup.name}</span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
            ) : (
              <p className="px-5 py-3 text-sm text-slate-500">No analyses yet.</p>
            )}
          </Card>
        </div>
        <Card className="overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ojas-logo.png" alt="OJAS: Discover where you stand and where you need to be." className="h-56 w-full object-cover" />
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm text-slate-600">Your starting point for evidence-led AI visibility decisions.</p>
            <LinkButton href="/research/new">
              Start a new analysis <ArrowRight className="h-4 w-4" />
            </LinkButton>
          </div>
        </Card>
      </div>

      <Card>
        <div className="border-b border-slate-100 px-5 py-4 text-sm font-semibold">All analyses</div>
        {!ready ? (
          <div className="h-24 animate-pulse" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {live.map((r) => {
              const s = STATUS[r.status];
              const client = r.setup.brands.find((b) => b.role === "client");
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/research/${r.id}/${s.next}`} className="font-medium text-slate-900 hover:text-indigo-600">
                        {r.setup.name}
                      </Link>
                      {r.isDemo && <Badge tone="amber">Demo data</Badge>}
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-500">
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
                      Open <ArrowRight className="h-4 w-4" />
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
