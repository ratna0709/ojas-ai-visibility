"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { Badge, Button, Card, CardHeader, pct } from "@/components/ui";
import { summarize } from "@/domain/analytics/findings";
import { exportWorkbook } from "@/client/export-workbook";
import { useResponses, useStore } from "@/client/store";

export default function SummaryPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const [busy, setBusy] = useState(false);

  const data = useMemo(() => (run.status === "complete" && rs.length ? summarize(run, rs) : null), [rs, run]);

  // Findings come from the server: Claude-written and number-checked when available, otherwise rule-based.
  const [insights, setInsights] = useState<{ findings: string[]; source: "llm" | "rules" } | null>(null);
  useEffect(() => {
    if (run.status !== "complete") return;
    fetch(`/api/runs/${run.id}/insights`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setInsights)
      .catch(() => setInsights(null));
  }, [run.id, run.status]);
  const findings = insights?.findings.length ? insights.findings : data?.ruleFindings ?? [];

  if (!data) return <p className="text-sm text-slate-600">The summary appears when collection is complete.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Executive Summary</h2>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / PDF
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await exportWorkbook(run, rs, findings);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download className="h-4 w-4" /> {busy ? "Preparing…" : "Export Excel (10 sheets)"}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Key findings"
            subtitle={`Every number is computed from the Citation and Response Logs · ${data.answers} answers, ${data.citations} citations`}
            action={insights?.source === "llm" ? <Badge tone="indigo">AI-written · numbers checked</Badge> : insights ? <Badge>Rule-based</Badge> : null}
          />
          <ol className="list-decimal space-y-2.5 py-4 pr-5 pl-10 text-sm text-slate-800">
            {findings.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ol>
        </Card>
        <Card>
          <CardHeader title="Method and limits" />
          <ul className="list-disc space-y-1.5 py-4 pr-5 pl-9 text-sm text-slate-600">
            <li>25 intent-based prompts, {run.setup.platforms.length} platforms, market {run.setup.market}.</li>
            <li>{(run.geminiRepeats ?? 1) > 1 ? `Gemini runs ${run.geminiRepeats} times per prompt; other platforms once.` : "Each platform answers every prompt once."}</li>
            <li>A citation shows where AI looked, not proof that a placement causes recommendations.</li>
            <li>Results are directional; Strong signals agree across most platforms.</li>
            {run.isDemo && <li className="font-medium text-amber-700">This run uses illustrative demo data.</li>}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Top 3 recommendations" subtitle="Highest Opportunity Scores, with their evidence on the Opportunity Board." />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          {data.top3.map((o, i) => (
            <div key={o.key} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-600 text-sm font-semibold text-white">{i + 1}</span>
                <Badge tone={o.confidence === "Strong" ? "green" : "amber"}>{o.confidence}</Badge>
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">{o.action}</p>
              <p className="mt-1 text-sm text-slate-600">
                {o.intent} prompts · {o.type} holds {pct(o.share)} of citations · gap {o.gap.toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
