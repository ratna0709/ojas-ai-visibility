"use client";

import { Badge, Card, CardHeader, pct } from "@/components/ui";
import { TARGETS, type Accuracy, type Measure } from "@/domain/review/accuracy";

const LABELS: Record<Measure, { name: string; what: string }> = {
  detection: { name: "Brand detection", what: "Named or not named, per brand and answer" },
  recommended: { name: "Recommended", what: "Recommended or only mentioned" },
  tone: { name: "Tone", what: "Positive, neutral or negative" },
  sourceType: { name: "Website type", what: "Type of each cited website" },
};

/** The tool's accuracy against people's reviews, with the calls it got wrong. */
export function AccuracyCard({ accuracy, title = "Accuracy against your reviews" }: { accuracy: Accuracy; title?: string }) {
  const a = accuracy;
  if (!a.answersReviewed)
    return (
      <Card>
        <CardHeader title={title} subtitle="No answers reviewed yet. Scores appear after the first review is saved." />
      </Card>
    );
  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={`${a.answersReviewed} answers reviewed by ${a.reviewers.join(", ")}.${a.agreement ? ` Reviewers agreed with each other on ${pct(a.agreement.value)} of ${a.agreement.n} calls; only agreed calls are scored.` : " Add a second reviewer for a firmer reference."} Ranges are 95% and narrow as more answers are reviewed.`}
      />
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-5 py-2 font-medium">Measure</th>
            <th className="px-5 py-2 font-medium">Tool matches people</th>
            <th className="px-5 py-2 font-medium">Calls checked</th>
            <th className="px-5 py-2 font-medium">Target</th>
            <th className="px-5 py-2 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(Object.keys(TARGETS) as Measure[]).map((m) => {
            const s = a.scores[m];
            return (
              <tr key={m}>
                <td className="px-5 py-2.5">
                  <span className="font-medium">{LABELS[m].name}</span>
                  <span className="block text-xs text-slate-500">{LABELS[m].what}</span>
                </td>
                <td className="tabular px-5 py-2.5">
                  {s.n ? (
                    <>
                      {pct(s.value)} <span className="text-xs text-slate-400">({pct(s.low)}–{pct(s.high)})</span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="tabular px-5 py-2.5">{s.n}</td>
                <td className="tabular px-5 py-2.5">{pct(TARGETS[m])}</td>
                <td className="px-5 py-2.5">
                  {!s.n ? null : s.low >= TARGETS[m] ? <Badge tone="green">met</Badge> : s.value >= TARGETS[m] ? <Badge tone="amber">on target, needs more reviews</Badge> : <Badge tone="red">below target</Badge>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {a.found.n > 0 && (
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
          Of the brand mentions people found, the tool found {pct(a.found.value)} ({a.found.n}). Of the mentions the tool reported, people confirmed {pct(a.correct.value)} ({a.correct.n}).
        </p>
      )}
      {a.misses.length > 0 && (
        <details className="border-t border-slate-100">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-slate-700">Calls the tool got wrong ({a.misses.length})</summary>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Answer</th>
                <th className="px-5 py-2 font-medium">Measure</th>
                <th className="px-5 py-2 font-medium">About</th>
                <th className="px-5 py-2 font-medium">Tool said</th>
                <th className="px-5 py-2 font-medium">People said</th>
                <th className="px-5 py-2 font-medium">Passage the tool used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {a.misses.slice(0, 100).map((m, i) => (
                <tr key={i}>
                  <td className="px-5 py-2 text-xs text-slate-500">{m.responseId}</td>
                  <td className="px-5 py-2">{LABELS[m.measure].name}</td>
                  <td className="px-5 py-2 font-medium">{m.subject}</td>
                  <td className="px-5 py-2 text-rose-700">{m.tool}</td>
                  <td className="px-5 py-2 text-emerald-700">{m.people}</td>
                  <td className="max-w-md px-5 py-2 text-xs text-slate-500">{m.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </Card>
  );
}
