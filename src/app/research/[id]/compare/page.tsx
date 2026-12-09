"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Card, CardHeader, Stat, inputCls, pct } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { answered } from "@/domain/analytics/analytics";
import { AGREE, comparePlatforms } from "@/domain/analytics/platform-compare";
import type { Platform } from "@/domain/types";

export default function ComparePage() {
  const { id } = useParams<{ id: string }>();
  const run = useStore().getRun(id)!;
  const rs = useResponses(run);
  const have = useMemo(() => run.setup.platforms.filter((p) => answered(rs).some((r) => r.platform === p)), [rs, run.setup.platforms]);
  const [a, setA] = useState<Platform | "">("");
  const [b, setB] = useState<Platform | "">("");
  const pa = a || have[0];
  const pb = b || have.find((p) => p !== pa);
  const c = useMemo(() => (pa && pb ? comparePlatforms(rs, run.prompts, run.setup.brands, pa, pb) : null), [rs, run.prompts, run.setup.brands, pa, pb]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">The comparison appears when collection is complete.</p>;
  if (!c) return <p className="text-sm text-slate-600">This run has answers from one platform only. Collect at least two platforms on the same prompts to compare them.</p>;

  const pick = (value: Platform, set: (p: Platform) => void, label: string) => (
    <select aria-label={label} className={inputCls + " w-56"} value={value} onChange={(e) => set(e.target.value as Platform)}>
      {have.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Compare two sources</h2>
          <p className="text-sm text-slate-600">The same prompts, answered by two platforms. Use it to judge whether a free source gives the same picture as a paid one.</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {pick(pa, setA, "First platform")} <span className="text-slate-500">against</span> {pick(pb!, setB, "Second platform")}
        </div>
      </div>

      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={c.verdict === "Same picture" ? "green" : c.verdict === "Different picture" ? "red" : "amber"}>{c.verdict}</Badge>
          <span className="text-sm text-slate-700">{c.prompts} prompts answered by both.</span>
        </div>
        {c.reasons.length > 0 && (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {c.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-500">
          &quot;Same picture&quot; needs {AGREE.minPrompts}+ shared prompts, {pct(AGREE.client)} agreement on the client, {pct(AGREE.overlap)} shared brands and no brand clearly different. These bars are our own judgement. Any two AI answers differ
          a little, even from the same platform.
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Agree on the client" value={pct(c.sameClient.value)} hint="both name it, or both leave it out" />
        <Stat label="Shared brands" value={pct(c.overlap)} hint="named by both, of those named by either" />
        <Stat label="Same first brand" value={pct(c.sameTop.value)} hint="the brand named first" />
        <Stat label="Cited sources" value={`${c.citations.a} / ${c.citations.b}`} hint={`${c.a} / ${c.b}`} />
      </div>

      <Card>
        <CardHeader title="Brand visibility on each" subtitle="Share of the shared prompts whose answer names the brand, with the 95% range." />
        <div className="overflow-x-auto px-5 py-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Brand</th>
                <th className="py-1.5 pr-3 font-medium">{c.a}</th>
                <th className="py-1.5 pr-3 font-medium">{c.b}</th>
                <th className="py-1.5 font-medium">Reading</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.brands.map((r) => (
                <tr key={r.name}>
                  <td className="py-2 pr-3 font-medium">
                    {r.name} {r.isClient && <Badge tone="indigo">client</Badge>}
                  </td>
                  {[r.a, r.b].map((x, i) => (
                    <td key={i} className="tabular py-2 pr-3">
                      {pct(x.value)}{" "}
                      <span className="text-xs text-slate-500">
                        ({pct(x.low)} to {pct(x.high)})
                      </span>
                    </td>
                  ))}
                  <td className="py-2">
                    <Badge tone={r.differs ? "red" : "slate"}>{r.differs ? "Clearly different" : "Within the margin of error"}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Prompt by prompt" subtitle="Least alike first." />
        <div className="overflow-x-auto px-5 py-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Prompt</th>
                <th className="py-1.5 pr-3 font-medium">{c.a} names</th>
                <th className="py-1.5 pr-3 font-medium">{c.b} names</th>
                <th className="py-1.5 font-medium">Shared</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.pairs.map((p) => (
                <tr key={p.promptId}>
                  <td className="max-w-80 py-2 pr-3 text-slate-700">{p.text}</td>
                  <td className="py-2 pr-3 text-xs text-slate-600">{p.a.join(", ") || "None"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-600">{p.b.join(", ") || "None"}</td>
                  <td className="tabular py-2">{pct(p.overlap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
