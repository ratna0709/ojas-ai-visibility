"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Card, cx } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { runView } from "@/domain/analytics/run-view";
import { buildActions } from "@/domain/analytics/actions";

const PRIO = { High: "bg-rose-50 text-rose-700", Medium: "bg-amber-50 text-amber-700", Low: "bg-slate-100 text-slate-600" };

export default function ActionPlanPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const v = useMemo(() => runView(rs, run), [rs, run]);
  const acts = useMemo(() => buildActions(v), [v]);
  const [team, setTeam] = useState("All");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState("");
  const key = `ojas-ticks-${run.id}`;
  useEffect(() => {
    try {
      setTicks(JSON.parse(localStorage.getItem(key) || "{}"));
    } catch {}
  }, [key]);
  const tick = (k: string, on: boolean) => {
    const t = { ...ticks, [k]: on };
    setTicks(t);
    try {
      localStorage.setItem(key, JSON.stringify(t));
    } catch {}
  };

  if (run.status !== "complete") return <p className="text-sm text-slate-600">The action plan appears when collection is complete.</p>;
  if (!v.answers) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  const teams = ["All", ...new Set(acts.flatMap((a) => a.teams))];
  const text = () => acts.map((a, i) => `${i + 1}. ${a.title} [${a.priority}, ${a.window}, ${a.teams.join("+")}]\n   Why: ${a.why}\n${a.steps.map((s) => "   - " + s).join("\n")}\n   Measure: ${a.measure}`).join("\n\n");
  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 1600);
  };
  const csv = () => {
    const esc = (s: unknown) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [["Rank", "Action", "Priority", "Window", "Effort", "Owner", "Evidence", "Steps", "Measure", "Targets"], ...acts.map((a, i) => [i + 1, a.title, a.priority, a.window, a.effort, a.teams.join(" + "), a.why, a.steps.join(" | "), a.measure, a.targets.join(" ")])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${v.client.name} action plan.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const top = acts[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Start with {top?.title.toLowerCase() ?? "the top source"}{acts[1] ? `, then ${acts[1].title.toLowerCase()}` : ""}</h2>
          <p className="text-sm text-slate-500">Each action follows from the source pattern on Opportunities, ordered by priority score. Tick steps as you go; your ticks stay in this browser.</p>
        </div>
        <div className="flex items-center gap-2">
          {msg && <span className="text-xs text-slate-500">{msg}</span>}
          <Button variant="secondary" onClick={() => navigator.clipboard.writeText(text()).then(() => flash("Copied"), () => flash("Copy blocked"))}>Copy plan</Button>
          <Button variant="secondary" onClick={csv}>Export CSV</Button>
        </div>
      </div>

      <div className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-3">
        {[
          ["Days 0–30", `${acts.slice(0, 2).map((a) => a.title).join("; ")} started`],
          ["Days 31–60", `${acts.slice(2, 4).map((a) => a.title).join("; ") || "Keep going on the first actions"}`],
          ["Days 61–90", "Finish the remaining actions; re-run OJAS to measure change"],
        ].map(([a, b], i) => (
          <div key={a} className={cx("p-4 text-sm", i > 0 && "border-slate-200 md:border-l max-md:border-t")}>
            <b className="mb-1 block text-xs font-bold text-indigo-700">{a}</b>
            {b}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {teams.map((t) => (
          <button key={t} onClick={() => setTeam(t)} className={cx("rounded-full border px-3.5 py-1.5 text-sm font-semibold", t === team ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white")}>
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {acts.map((a, i) => {
          if (team !== "All" && !a.teams.includes(team)) return null;
          const o = open[a.id] ?? (i === 0 && team === "All");
          return (
            <Card key={a.id} className="overflow-hidden">
              <button className="grid w-full grid-cols-[56px_minmax(0,1fr)_auto_32px] items-center gap-4 px-5 py-4 text-left max-md:grid-cols-[44px_minmax(0,1fr)_32px]" onClick={() => setOpen((s) => ({ ...s, [a.id]: !o }))}>
                <span className="text-2xl font-extrabold text-indigo-700">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  <span className="block font-semibold">{a.title}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{a.why}</span>
                </span>
                <span className="flex flex-wrap justify-end gap-1.5 max-md:hidden">
                  <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-semibold", PRIO[a.priority])}>{a.priority} priority</span>
                  {a.teams.map((t) => <span key={t} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{t}</span>)}
                </span>
                <ChevronDown className={cx("h-5 w-5 text-slate-400 transition-transform", o && "rotate-180")} />
              </button>
              {o && (
                <div className="grid gap-6 border-t border-slate-100 px-5 py-5 md:grid-cols-[1.2fr_1fr] md:pl-[96px]">
                  <div>
                    <div className="mb-3.5 rounded-lg bg-indigo-50 px-3.5 py-3 text-sm"><b>Evidence:</b> {a.why}</div>
                    <h3 className="mb-2 text-sm font-semibold">Steps</h3>
                    {a.steps.map((s, j) => {
                      const k = `${a.id}-${j}`;
                      return (
                        <label key={k} className="flex items-start gap-2.5 py-1.5 text-sm">
                          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={!!ticks[k]} onChange={(e) => tick(k, e.target.checked)} />
                          <span>{s}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 text-sm">
                      <dt className="text-slate-500">Window</dt><dd className="font-semibold">{a.window}</dd>
                      <dt className="text-slate-500">Effort</dt><dd className="font-semibold">{a.effort}</dd>
                      <dt className="text-slate-500">Owner</dt><dd className="font-semibold">{a.teams.join(" + ")}</dd>
                      <dt className="text-slate-500">Measure</dt><dd className="font-semibold">{a.measure}</dd>
                    </dl>
                    <h3 className="mb-1.5 mt-4 text-sm font-semibold">Targets</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {a.targets.length ? a.targets.map((t) => <span key={t} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-[13px]">{t}</span>) : <span className="text-sm text-slate-500">No uncovered sites in this group.</span>}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
