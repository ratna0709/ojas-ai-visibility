"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Card, CardHeader, cx, pct } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { usePlan } from "@/client/use-plan";
import { MIN_PAGES, patternGap, patterns, type PatternLevel } from "@/domain/analytics/patterns";
import type { SourceType } from "@/domain/types";

const TONE: Record<PatternLevel, "green" | "amber" | "slate"> = { "Strong pattern": "green", Emerging: "amber", Hypothesis: "slate" };

export default function PatternsPage() {
  const { id } = useParams<{ id: string }>();
  const run = useStore().getRun(id)!;
  const rs = useResponses(run);
  const { view } = usePlan(id);
  const all = useMemo(() => patterns(rs), [rs]);
  const [picked, setPicked] = useState<SourceType | null>(null);
  const client = run.setup.brands.find((b) => b.role === "client");

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Patterns appear when collection is complete.</p>;
  if (!all.length) return <p className="text-sm text-slate-600">No answer in this run cites a source, so there are no pages to compare.</p>;

  const p = all.find((x) => x.type === picked) ?? all[0];
  const gap = patternGap(p, view?.client.features ?? null);
  const missing = gap.filter((g) => g.client === "Missing");

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Patterns</h2>
        <p className="text-sm text-slate-600">
          What the pages AI cites have in common, by website type. We open each cited page and check it for a fixed list of features. A shared feature is a lead worth testing, not proof that it causes the citation.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {all.map((x) => (
          <button
            key={x.type}
            onClick={() => setPicked(x.type)}
            className={cx("rounded-full border px-3 py-1.5 text-sm", x.type === p.type ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
          >
            {x.type} <span className={cx("tabular text-xs", x.type === p.type ? "text-indigo-100" : "text-slate-500")}>{x.cited}</span>
          </button>
        ))}
      </div>

      <Card>
        <CardHeader
          title={`${p.type}: what the cited pages share`}
          subtitle={
            <>
              {p.cited} page{p.cited === 1 ? "" : "s"} cited {p.citations} time{p.citations === 1 ? "" : "s"}; {p.read} opened and read. Sites: {p.sites.slice(0, 5).join(", ")}
              {p.sites.length > 5 ? ` and ${p.sites.length - 5} more` : ""}.
            </>
          }
        />
        {p.read === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-600">None of these pages could be opened (the sites block automated readers), so there is nothing to compare yet.</p>
        ) : (
          <div className="px-5 py-4">
            {p.read < MIN_PAGES && (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Only {p.read} page{p.read === 1 ? "" : "s"} read: too few to call anything a pattern. Everything below is a hypothesis until more checks add pages.
              </p>
            )}
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Feature</th>
                  <th className="w-1/3 py-1.5 pr-3 font-medium">Share of pages read</th>
                  <th className="py-1.5 pr-3 font-medium">Pages</th>
                  <th className="py-1.5 font-medium">Strength</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.rows.map((r) => (
                  <tr key={r.feature}>
                    <td className="py-2 pr-3 text-slate-800">{r.label}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-indigo-600" style={{ width: `${r.share.value * 100}%` }} />
                        </div>
                        <span className="tabular w-10 text-right font-medium">{pct(r.share.value)}</span>
                      </div>
                    </td>
                    <td className="tabular py-2 pr-3 text-slate-600">
                      {r.pages} of {p.read}
                    </td>
                    <td className="py-2">
                      <Badge tone={TONE[r.level]}>{r.level}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">
              Strong pattern: 70% or more of the pages read. Emerging: 40% or more. Hypothesis: less, or fewer than {MIN_PAGES} pages read.
            </p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title={`${client?.name ?? "Client"} against this pattern`}
          subtitle={
            view?.client.pages.length
              ? `Compared with ${view.client.pages.length} of ${client?.name}'s own page${view.client.pages.length === 1 ? "" : "s"}: ${view.client.pages.slice(0, 3).join(", ")}`
              : undefined
          }
        />
        <div className="px-5 py-4 text-sm">
          {!view ? (
            <p className="text-slate-500">Reading the client&apos;s pages…</p>
          ) : !view.client.features ? (
            <p className="text-slate-600">
              {run.isDemo ? "The demo data has no client page to compare in this view." : `${client?.domain ?? "The client's site"} could not be opened, so its pages cannot be compared.`}
            </p>
          ) : gap.length === 0 ? (
            <p className="text-slate-600">No feature is shared by 40% or more of these pages yet, so there is nothing to compare against.</p>
          ) : (
            <>
              <table className="w-full">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Pattern element</th>
                    <th className="py-1.5 pr-3 font-medium">Cited pages</th>
                    <th className="py-1.5 font-medium">{client?.name}&apos;s pages</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gap.map((g) => (
                    <tr key={g.feature}>
                      <td className="py-2 pr-3 text-slate-800">{g.label}</td>
                      <td className="tabular py-2 pr-3 text-slate-600">{pct(g.share)}</td>
                      <td className="py-2">
                        <Badge tone={g.client === "Present" ? "green" : "red"}>{g.client}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-slate-700">
                {missing.length
                  ? `Missing on the client pages we read: ${missing.map((m) => m.label.toLowerCase()).join("; ")}.`
                  : "The client pages we read have every element of this pattern."}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                We read the home page and any client page the answers cite, not the whole site. &quot;Missing&quot; means not found on those pages.
              </p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
