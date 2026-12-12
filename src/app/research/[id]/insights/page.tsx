"use client";

import { useParams } from "next/navigation";
import { useMemo } from "react";
import { Card, CardHeader } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { buildInsights } from "@/domain/analytics/insights";

const CARDS = [
  { key: "strong", label: "Strong signal", tone: "bg-emerald-50 text-emerald-700" },
  { key: "gap", label: "Visibility gap", tone: "bg-amber-50 text-amber-700" },
  { key: "opportunity", label: "Opportunity", tone: "bg-sky-50 text-sky-700" },
] as const;

export default function InsightsPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const ins = useMemo(() => buildInsights(rs, run), [rs, run]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Insights appear when collection is complete.</p>;
  if (!ins.answers) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {CARDS.map((c) => (
          <Card key={c.key} className="p-5">
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${c.tone}`}>{c.label}</span>
            <h3 className="mt-3 text-base font-semibold">{ins[c.key].title}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{ins[c.key].text}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Key insights" subtitle={`From ${ins.answers} real AI answers in this check.`} />
        <ul className="space-y-2.5 px-5 py-4 text-sm text-slate-800">
          {ins.points.map((t, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-indigo-50 text-[11px] font-semibold text-indigo-700">{i + 1}</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="What to investigate next" />
        <ul className="divide-y divide-slate-100 text-sm text-slate-700">
          {ins.next.map((t) => (
            <li key={t} className="px-5 py-3">{t}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
