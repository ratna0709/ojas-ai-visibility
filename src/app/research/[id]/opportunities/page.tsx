"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { Badge, Card, cx, inputCls, pct } from "@/components/ui";
import { answered, inSlice, opportunities, type Opportunity } from "@/domain/analytics/analytics";
import { useResponses, useStore } from "@/client/store";
import { INTENTS, type Intent, type Response, type Run } from "@/domain/types";

const EFFORT: Record<number, string> = { 1: "Easy", 0.7: "Medium", 0.5: "Hard" };

export default function OpportunitiesPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const [intent, setIntent] = useState<Intent | "">("");
  const all = useMemo(() => opportunities(rs, run.prompts, run.setup.platforms), [rs, run.prompts, run.setup.platforms]);
  const list = all.filter((o) => !intent || o.intent === intent).slice(0, intent ? 12 : 15);
  const max = all[0]?.score || 1;

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Opportunities appear when collection is complete.</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Opportunity Board</h2>
          <p className="text-sm text-slate-600">
            Score = Citation Share × Intent Value × Gap × Ease. Higher means AI relies on that source type, the question is closer to purchase, competitors are there and the client is not, and the work is easier.
          </p>
        </div>
        <select id="intent-filter" className={inputCls + " w-52"} value={intent} onChange={(e) => setIntent(e.target.value as Intent | "")}>
          <option value="">All intents</option>
          {INTENTS.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {list.map((o, i) => (
          <OpportunityRow key={o.key} o={o} rank={all.indexOf(o) + 1} max={max} run={run} rs={rs} defaultOpen={i === 0 && !intent} />
        ))}
      </div>
    </div>
  );
}

function OpportunityRow({ o, rank, max, run, rs, defaultOpen }: { o: Opportunity; rank: number; max: number; run: Run; rs: Response[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const pm = useMemo(() => new Map(run.prompts.map((p) => [p.id, p])), [run.prompts]);
  const client = run.setup.brands.find((b) => b.role === "client")!;
  const evidence = useMemo(
    () =>
      answered(rs.filter((r) => inSlice(r, pm, { intent: o.intent })))
        .flatMap((r) => r.citations.filter((c) => c.sourceType === o.type).map((c) => ({ r, c })))
        .slice(0, 8),
    [rs, pm, o.intent, o.type],
  );
  const comps = o.pagesAny - o.pagesClient;

  return (
    <Card className={cx(rank <= 3 && "ring-1 ring-indigo-200")}>
      <button className="flex w-full flex-wrap items-center gap-4 px-5 py-4 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={cx("tabular grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold", rank <= 3 ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600")}>{rank}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{o.action}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone="indigo">{o.intent}</Badge>
            <Badge>{o.type}</Badge>
            <Badge tone={o.confidence === "Strong" ? "green" : "amber"}>{o.confidence} signal</Badge>
            {o.robust && (
              <Badge tone="sky">
                <ShieldCheck className="h-3 w-3" /> Robust
              </Badge>
            )}
          </div>
        </div>
        <div className="w-40">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Score</span>
            <span className="tabular font-semibold text-slate-900">{(o.score * 100).toFixed(1)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${(o.score / max) * 100}%` }} />
          </div>
        </div>
        <ChevronDown className={cx("h-4 w-4 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="border-t border-slate-100 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-5">
            {[
              ["Citation Share", pct(o.share), `${o.citations} of ${o.sliceCitations} citations`],
              ["Intent value", `×${o.intentValue}`, o.intent],
              ["Gap", o.gap.toFixed(2), `${o.pagesClient} pages feature client, ${comps} competitors only`],
              ["Effort", EFFORT[o.ease] ?? o.ease, `ease ×${o.ease}`],
              ["Agreement", `${o.agreement}/${o.platformsUsed}`, o.stability !== null ? `Gemini repeats ${o.stability}/3` : "platforms in top 3"],
            ].map(([k, v, h]) => (
              <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
                <div className="text-xs text-slate-500">{k}</div>
                <div className="tabular text-base font-semibold">{v}</div>
                <div className="text-[11px] text-slate-500">{h}</div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Evidence card</div>
            <p className="mt-1 text-slate-800">
              For <strong>{o.intent.toLowerCase()}</strong> prompts, <strong>{o.type}</strong> sources hold <strong>{pct(o.share)}</strong> of citations (n = {o.sliceCitations}).{" "}
              {o.type === "Competitor site"
                ? `AI cites competitor pages ${o.citations} times; ${client.name} needs comparable own-site content.`
                : `${client.name} is featured on ${o.pagesClient} of these pages, while ${comps} feature only competitors.`}{" "}
              Recommended action: {o.action.toLowerCase()}.
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Prompt</th>
                  <th className="py-1.5 pr-3 font-medium">Platform</th>
                  <th className="py-1.5 pr-3 font-medium">Cited page</th>
                  <th className="py-1.5 font-medium">Brands on page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evidence.map(({ r, c }) => (
                  <tr key={r.id + c.url}>
                    <td className="max-w-56 truncate py-2 pr-3 text-slate-700">{pm.get(r.promptId)?.text}</td>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{r.platform}</td>
                    <td className="max-w-72 py-2 pr-3">
                      <div className="truncate font-medium">{c.title}</div>
                      <div className="truncate text-xs text-slate-500">{c.url}</div>
                    </td>
                    <td className="py-2 text-xs">
                      {c.featuresClient === null ? (
                        <span className="text-slate-400">Page not fetched</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {c.featuresClient && <Badge tone="green">{client.name}</Badge>}
                          {c.featuresCompetitors.map((n) => (
                            <Badge key={n}>{n}</Badge>
                          ))}
                          {!c.featuresClient && c.featuresCompetitors.length === 0 && <span className="text-slate-400">None tracked</span>}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
