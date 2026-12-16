"use client";

import { useParams } from "next/navigation";
import { useMemo } from "react";
import { ArrowRight, CheckCircle2, Download, Sparkles } from "lucide-react";
import { Card, CardHeader, LinkButton, PageHeader } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { buildInsights } from "@/domain/analytics/insights";

const CARDS = [
  { key: "strong", label: "Strong signal", tone: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80" },
  { key: "gap", label: "Visibility gap", tone: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80" },
  { key: "opportunity", label: "Opportunity", tone: "bg-[#e2f2f7] text-[#216478] ring-1 ring-[#b8dfe9]" },
] as const;

export default function InsightsPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const ins = useMemo(() => buildInsights(rs, run), [rs, run]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Insights appear when collection is complete.</p>;
  if (!ins.answers) return <div className="h-40 animate-pulse rounded-2xl bg-white/60" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights & Recommendations"
        description="Turn insights into impact."
        actions={
          <LinkButton variant="secondary" href={`/research/${id}/pitch-deck`}>
            <Download className="h-4 w-4" /> Export Report
          </LinkButton>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {CARDS.map((c) => (
          <Card key={c.key} className="p-5">
            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${c.tone}`}>{c.label}</span>
            <h3 className="mt-3 text-base font-semibold text-slate-900">{ins[c.key].title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{ins[c.key].text}</p>
          </Card>
        ))}
      </div>

      {/* 2-column Key Insights & Recommended Actions matching reference */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Key Insights" subtitle={`From ${ins.answers} real AI answers in this check.`} />
          <ul className="space-y-3 px-5 py-4 text-sm text-slate-700">
            {ins.points.map((t, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#e2f2f7] text-[11px] font-bold text-[#2b7a91]">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{t}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Recommended Actions" subtitle="What to investigate and act on next." />
          <ul className="space-y-3 px-5 py-4 text-sm text-slate-700">
            {ins.next.map((t) => (
              <li key={t} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2b7a91]" />
                <span className="leading-relaxed">{t}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Potential Visibility Growth banner matching reference */}
      <Card className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-white/90 via-[#eef8fb]/90 to-[#e0f2f7]/90 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-full bg-[#d8eef5] text-[#2b7a91]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">Potential Visibility Growth</span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                Action Plan Ready
              </span>
            </div>
            <p className="text-xs text-slate-500">Review prioritized source targets and projected impact.</p>
          </div>
        </div>
        <LinkButton href={`/research/${id}/action-plan`}>
          View Detailed Report <ArrowRight className="h-4 w-4" />
        </LinkButton>
      </Card>
    </div>
  );
}
