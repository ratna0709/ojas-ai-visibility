"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { useStore } from "@/client/store";
import type { AnswerAnalysisRecord, CitationIntelligenceReport, CitationPageRecord } from "@/domain/citation-intelligence/types";

interface CiPayload {
  report: CitationIntelligenceReport | null;
  citationPages: CitationPageRecord[];
  answerAnalyses: AnswerAnalysisRecord[];
}

export default function CitationIntelligencePage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id);
  const [data, setData] = useState<CiPayload | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/runs/${id}/citation-intelligence`);
    if (res.ok) setData(await res.json());
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const report = data?.report;
  const active = report && report.status !== "complete" && report.status !== "failed";

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      fetch(`/api/runs/${id}/citation-intelligence`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "step" }),
      })
        .then(() => load())
        .catch(() => {});
    }, 3500);
    return () => clearInterval(timer);
  }, [active, id, load]);

  async function trigger(action: "start" | "step") {
    setBusy(true);
    try {
      await fetch(`/api/runs/${id}/citation-intelligence`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!run || run.status !== "complete") {
    return <p className="text-sm text-slate-600">Citation Intelligence unlocks once collection is complete.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">Citation Intelligence</h2>
            <Badge tone={report?.status === "complete" ? "green" : report?.status === "failed" ? "red" : "amber"}>
              {report ? report.status.replace(/_/g, " ") : "not started"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {report?.disclaimer ?? "Analyses crawled citation pages, complete AI answers, and your own website to surface evidence-backed content gaps."}
          </p>
        </div>
        <div className="flex gap-2">
          {!report && (
            <Button onClick={() => trigger("start")} disabled={busy}>
              <Play className="mr-1.5 h-3.5 w-3.5" /> Run analysis
            </Button>
          )}
          {report && report.status !== "complete" && (
            <Button onClick={() => trigger("step")} disabled={busy}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Advance step
            </Button>
          )}
          {report && (
            <Button variant="secondary" onClick={load} disabled={busy}>
              Refresh
            </Button>
          )}
        </div>
      </div>

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="text-xs text-slate-500">Citation URLs crawled</div>
              <div className="mt-1 text-2xl font-bold">{report.coverage.crawledUrls} / {report.coverage.uniqueUrls}</div>
              <div className="mt-1 text-xs text-slate-500">{report.coverage.failedUrls} failed · {report.coverage.needsJsUrls} JS-shell</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Representative deep analyses</div>
              <div className="mt-1 text-2xl font-bold">{report.coverage.representativePagesAnalyzed}</div>
              <div className="mt-1 text-xs text-slate-500">Selected across topic/type clusters</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">LLM answers analyzed</div>
              <div className="mt-1 text-2xl font-bold">{report.coverage.answersAnalyzed}</div>
              <div className="mt-1 text-xs text-slate-500">Structure, topics, entities, comparisons</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Client pages crawled</div>
              <div className="mt-1 text-2xl font-bold">{report.coverage.clientPagesCrawled}</div>
              <div className="mt-1 text-xs text-slate-500">Compared against observed patterns</div>
            </Card>
          </div>

          {report.recommendations.length > 0 && (
            <Card>
              <CardHeader title="Evidence-backed recommendations" subtitle="What to add, improve, restructure, or create on your website" />
              <div className="divide-y divide-slate-100">
                {report.recommendations.map((rec) => (
                  <div key={rec.id} className="space-y-2 p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={rec.priority === "High" ? "red" : rec.priority === "Medium" ? "amber" : "slate"}>{rec.priority}</Badge>
                      <Badge tone="indigo">{rec.action}</Badge>
                      <h3 className="text-sm font-semibold text-slate-900">{rec.title}</h3>
                    </div>
                    <p className="text-sm text-slate-600">{rec.rationale}</p>
                    {rec.evidence.length > 0 && (
                      <div className="text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Evidence:</span> {rec.evidence.join(" · ")}
                      </div>
                    )}
                    {rec.referenceUrls && rec.referenceUrls.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Example reference source(s):</span>
                        {rec.referenceUrls.map((ref, idx) => (
                          <a
                            key={idx}
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-indigo-600 hover:bg-indigo-50 hover:underline"
                          >
                            {ref.platform ? `${ref.platform}: ` : ""}{ref.title || ref.url}
                          </a>
                        ))}
                      </div>
                    )}
                    {rec.affectedClientUrls.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Affected client URLs:</span>
                        {rec.affectedClientUrls.map((u, idx) => (
                          <a key={idx} href={u} target="_blank" rel="noopener noreferrer" className="text-slate-600 underline hover:text-indigo-600">
                            {u}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {report.combinedPatterns.length > 0 && (
            <Card>
              <CardHeader title="Combined citation & answer patterns" subtitle="Recurring characteristics observed across cited pages and LLM responses" />
              <div className="divide-y divide-slate-100">
                {report.combinedPatterns.map((p) => (
                  <div key={p.id} className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span className="text-sm font-semibold text-slate-900">{p.title}</span>
                      </div>
                      <span className="text-xs text-slate-500">{p.citationSupportCount} pages · {p.answerSupportCount} answers</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{p.description}</p>
                    {p.exampleUrls.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium text-slate-700">Example cited URL(s):</span>
                        {p.exampleUrls.map((u, idx) => (
                          <a
                            key={idx}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded bg-slate-100 px-2 py-0.5 text-indigo-600 hover:bg-indigo-50 hover:underline"
                          >
                            {u}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {report.coverage.failedUrlList.length > 0 && (
            <Card>
              <CardHeader title="Failed or skipped citation URLs" subtitle="Tracked for transparency and retry diagnostics" />
              <ul className="divide-y divide-slate-100 text-xs">
                {report.coverage.failedUrlList.map((f, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="flex items-center gap-2 truncate text-slate-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      {f.url}
                    </span>
                    <span className="shrink-0 text-slate-500">{f.error}</span>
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

