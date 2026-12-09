"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, inputCls, pct } from "@/components/ui";
import { useStore } from "@/client/store";
import { usePlan } from "@/client/use-plan";
import { expectedAt } from "@/domain/plan/projection";
import { TASK_STATUSES, type PlanTask, type TaskStatus } from "@/domain/plan/types";
import { SOURCE_TYPES, type SourceType } from "@/domain/types";

const TONE: Record<TaskStatus, "slate" | "sky" | "amber" | "green" | "red"> = { "To do": "slate", "In progress": "sky", "In review": "amber", Done: "green", Dropped: "red" };

export default function TrackerPage() {
  const { id } = useParams<{ id: string }>();
  const run = useStore().getRun(id)!;
  const { view, plan, save, error } = usePlan(id);
  const [tasks, setTasks] = useState<PlanTask[] | null>(null);
  const client = run.setup.brands.find((b) => b.role === "client");
  useEffect(() => {
    if (plan && !tasks) setTasks(plan.tasks);
  }, [plan, tasks]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">The tracker appears when collection is complete.</p>;
  if (!view || !plan || !tasks) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  /** Change the list on screen now, and save it. Text fields save when you leave them. */
  const commit = (next: PlanTask[]) => {
    setTasks(next);
    return save({ ...plan, tasks: next });
  };
  const edit = (tid: string, patch: Partial<PlanTask>, persist: boolean) => {
    const next = tasks.map((t) => (t.id === tid ? { ...t, ...patch } : t));
    if (persist) commit(next);
    else setTasks(next);
  };
  const add = () => commit([...tasks, { id: `t-${Date.now().toString(36)}`, title: "New task", owner: "", status: "To do", kpi: "", type: "Other", createdAt: new Date().toISOString() }]);

  const sp = plan.projection;
  const live = tasks.filter((t) => t.status !== "Dropped");
  const done = live.filter((t) => t.status === "Done").length;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Tracker</h2>
        <p className="text-sm text-slate-600">Who is doing what, and whether the mention rate is moving the way the saved target said it would.</p>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      <Card>
        <CardHeader
          title="Tasks"
          subtitle={live.length ? `${done} of ${live.length} done` : "No tasks yet"}
          action={
            <Button variant="secondary" onClick={add}>
              <Plus className="h-4 w-4" /> Add task
            </Button>
          }
        />
        {tasks.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-600">
            Create tasks from a plan in{" "}
            <Link className="text-indigo-700 underline" href={`/research/${id}/execution`}>
              Execution
            </Link>
            , or add one by hand.
          </p>
        ) : (
          <div className="overflow-x-auto px-5 py-3">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Task</th>
                  <th className="py-1.5 pr-3 font-medium">Type</th>
                  <th className="py-1.5 pr-3 font-medium">Owner</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 pr-3 font-medium">How we will know</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((t) => (
                  <tr key={t.id} className={t.status === "Dropped" ? "opacity-60" : undefined}>
                    <td className="min-w-64 py-2 pr-3">
                      <input aria-label="Task" className={inputCls} value={t.title} onChange={(e) => edit(t.id, { title: e.target.value }, false)} onBlur={() => void (t.title.trim() ? commit(tasks) : null)} />
                      {t.url && (
                        <a className="mt-0.5 block max-w-72 truncate text-xs text-indigo-700 hover:underline" href={`https://${t.url}`} target="_blank" rel="noreferrer">
                          {t.url}
                        </a>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <select aria-label="Website type" className={inputCls + " w-40"} value={t.type} onChange={(e) => edit(t.id, { type: e.target.value as SourceType }, true)}>
                        {SOURCE_TYPES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pr-3">
                      <input aria-label="Owner" placeholder="Name" className={inputCls + " w-32"} value={t.owner} onChange={(e) => edit(t.id, { owner: e.target.value }, false)} onBlur={() => commit(tasks)} />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <select aria-label="Status" className={inputCls + " w-32"} value={t.status} onChange={(e) => edit(t.id, { status: e.target.value as TaskStatus }, true)}>
                          {TASK_STATUSES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                        <Badge tone={TONE[t.status]}>{t.status}</Badge>
                      </div>
                    </td>
                    <td className="min-w-56 py-2 pr-3">
                      <input aria-label="How we will know" className={inputCls} value={t.kpi} onChange={(e) => edit(t.id, { kpi: e.target.value }, false)} onBlur={() => commit(tasks)} />
                    </td>
                    <td className="py-2">
                      <Button variant="ghost" aria-label="Remove task" onClick={() => commit(tasks.filter((x) => x.id !== t.id))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Target against measured" subtitle={`${client?.name ?? "Client"} mention rate: what the saved target expects at each later check, and what the check found.`} />
        <div className="px-5 py-4 text-sm">
          {!sp ? (
            <p className="text-slate-600">
              No target saved yet. Choose one in{" "}
              <Link className="text-indigo-700 underline" href={`/research/${id}/projection`}>
                Projection
              </Link>
              .
            </p>
          ) : (
            <>
              <table className="w-full">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Check</th>
                    <th className="py-1.5 pr-3 font-medium">Date</th>
                    <th className="py-1.5 pr-3 font-medium">Target</th>
                    <th className="py-1.5 pr-3 font-medium">Measured</th>
                    <th className="py-1.5 font-medium">Reading</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 pr-3">This run (start)</td>
                    <td className="py-2 pr-3 text-slate-600">{new Date(sp.savedAt).toLocaleDateString()}</td>
                    <td className="tabular py-2 pr-3">{pct(sp.baseline)}</td>
                    <td className="tabular py-2 pr-3">{pct(sp.baseline)}</td>
                    <td className="py-2 text-slate-500">Starting point</td>
                  </tr>
                  {view.actual.map((a) => {
                    const days = (Date.parse(a.at) - Date.parse(sp.savedAt)) / 86_400_000;
                    const want = expectedAt(sp, days);
                    // The measured rate has its own range: only call it ahead or behind when the target falls outside it.
                    const reading = days < 0 ? "Before the target was saved" : want > a.rate.high ? "Behind target" : want < a.rate.low ? "Ahead of target" : "Within the margin of error";
                    return (
                      <tr key={a.runId}>
                        <td className="py-2 pr-3">
                          <Link className="text-indigo-700 hover:underline" href={`/research/${a.runId}/results`}>
                            Check #{a.checkNo}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 text-slate-600">{new Date(a.at).toLocaleDateString()}</td>
                        <td className="tabular py-2 pr-3">{days < 0 ? "—" : pct(want)}</td>
                        <td className="tabular py-2 pr-3">
                          {pct(a.rate.value)}{" "}
                          <span className="text-xs text-slate-500">
                            ({pct(a.rate.low)} to {pct(a.rate.high)}, n = {a.rate.n})
                          </span>
                        </td>
                        <td className="py-2">
                          <Badge tone={reading === "Behind target" ? "red" : reading === "Ahead of target" ? "green" : "slate"}>{reading}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-slate-500">
                Target at 6 months: {pct(sp.projected)} ({sp.scenario}, {pct(sp.conversion)} assumed conversion).{" "}
                {view.actual.length === 0 && (run.projectId ? "No later check of this project has finished yet." : "This run is not part of a project, so there are no later checks to compare. Start a project to track over time.")}
              </p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
