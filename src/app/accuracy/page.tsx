"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AccuracyCard } from "@/components/accuracy-card";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import type { Accuracy } from "@/domain/review/accuracy";

interface Payload {
  accuracy: Accuracy;
  runs: { runId: string; name: string; checkNo?: number; reviewed: number }[];
}

/** The tool's measured accuracy across every reviewed answer of every real check. */
export default function AccuracyPage() {
  const [data, setData] = useState<Payload | null>(null);
  useEffect(() => {
    fetch("/api/accuracy", { cache: "no-store" })
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="Accuracy & Validation" description="How often the tool reads an AI answer the way people do. Measured on real answers your team reviewed by hand; aim for about 100 reviewed answers." />
      {!data ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
      ) : (
        <>
          <AccuracyCard accuracy={data.accuracy} title="All reviewed answers" />
          <Card>
            <CardHeader title="Reviewed checks" subtitle="Open a check's Review tab to review more of its answers." />
            <ul className="divide-y divide-slate-100 text-sm">
              {data.runs.map((r) => (
                <li key={r.runId} className="flex items-center justify-between px-5 py-3">
                  <Link className="text-indigo-700 hover:underline" href={`/research/${r.runId}/review`}>
                    {r.name}
                    {r.checkNo ? ` · check #${r.checkNo}` : ""}
                  </Link>
                  <span className="tabular text-slate-600">{r.reviewed} answers reviewed</span>
                </li>
              ))}
              {!data.runs.length && <li className="px-5 py-6 text-center text-slate-500">Nothing reviewed yet. Open a completed check and choose Review.</li>}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
