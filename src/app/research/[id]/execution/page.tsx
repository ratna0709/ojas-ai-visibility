"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronDown, ListPlus } from "lucide-react";
import { Badge, Button, Card, cx, pct } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { usePlan } from "@/client/use-plan";
import { blueprints, type Blueprint } from "@/domain/plan/execution";
import type { PlanTask } from "@/domain/plan/types";

/** One task per target page (top five); a type with no target page gets one task for the whole action. */
function tasksFor(b: Blueprint, existing: PlanTask[]): PlanTask[] {
  const now = new Date().toISOString();
  const id = () => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const have = new Set(existing.filter((t) => t.type === b.type).map((t) => t.url ?? ""));
  if (!b.targets.length) return have.has("") ? [] : [{ id: id(), title: b.action, owner: "", status: "To do", kpi: b.kpi, type: b.type, createdAt: now }];
  return b.targets
    .slice(0, 5)
    .filter((t) => !have.has(t.url))
    .map((t) => ({
      id: id(),
      title: b.type === "Competitor site" ? `Write our own page to answer ${t.domain}: ${t.title}` : `Get onto ${t.domain}: ${t.title}`,
      owner: "",
      status: "To do" as const,
      kpi: b.type === "Competitor site" ? `Our page cited in the ${t.answers} answer${t.answers === 1 ? "" : "s"} that cite this one` : `Named on the page, then in the ${t.answers} answer${t.answers === 1 ? "" : "s"} that cite it`,
      type: b.type,
      url: t.url,
      createdAt: now,
    }));
}

export default function ExecutionPage() {
  const { id } = useParams<{ id: string }>();
  const run = useStore().getRun(id)!;
  const rs = useResponses(run);
  const { plan, save, error } = usePlan(id);
  const list = useMemo(() => blueprints(rs, run.prompts, run.setup.brands), [rs, run.prompts, run.setup.brands]);
  const client = run.setup.brands.find((b) => b.role === "client");

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Execution plans appear when collection is complete.</p>;
  if (!list.length) return <p className="text-sm text-slate-600">No answer in this run cites a source, so there is no page to act on yet.</p>;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Execution</h2>
        <p className="text-sm text-slate-600">
          One plan per website type, built from this run: the exact pages to act on, what such pages usually contain, and how to tell it worked. Turn a plan into tasks and follow them in the{" "}
          <Link className="text-indigo-700 underline" href={`/research/${id}/tracker`}>
            Tracker
          </Link>
          .
        </p>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
      {list.map((b, i) => (
        <BlueprintCard key={b.type} b={b} clientName={client?.name ?? "the client"} defaultOpen={i === 0} tasks={plan?.tasks ?? null} onCreate={(ts) => save({ ...plan!, tasks: [...plan!.tasks, ...ts] })} />
      ))}
    </div>
  );
}

function BlueprintCard({ b, clientName, defaultOpen, tasks, onCreate }: { b: Blueprint; clientName: string; defaultOpen: boolean; tasks: PlanTask[] | null; onCreate: (t: PlanTask[]) => Promise<boolean> }) {
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const fresh = tasks ? tasksFor(b, tasks) : [];
  const made = tasks?.filter((t) => t.type === b.type).length ?? 0;
  const own = b.type === "Client site" || b.type === "Competitor site";

  return (
    <Card>
      <button className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-900">{b.action}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone="indigo">{b.type}</Badge>
            <span>{pct(b.share)} of citations</span>
            <span>
              {b.targets.length} target page{b.targets.length === 1 ? "" : "s"}
            </span>
            {made > 0 && <Badge tone="green">{made} in tracker</Badge>}
          </div>
        </div>
        <ChevronDown className={cx("h-4 w-4 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-slate-100 px-5 py-4 text-sm">
          <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Evidence</div>
            <p className="mt-1 text-slate-800">
              {b.type} pages hold <strong>{pct(b.share)}</strong> of all citations ({b.citations}) across <strong>{b.pages}</strong> page{b.pages === 1 ? "" : "s"}.{" "}
              {own
                ? b.type === "Client site"
                  ? `These are ${clientName}'s own pages: protect them and build more like them.`
                  : `These are competitors' own pages: ${clientName} needs its own page for the same questions.`
                : `We could read ${b.read} of them: ${b.withClient} name ${clientName}, and ${b.targets.length} name a competitor but not ${clientName}.`}
            </p>
          </div>

          {b.targets.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Target pages</div>
              <table className="w-full">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Page</th>
                    <th className="py-1.5 pr-3 font-medium">Answers citing it</th>
                    <th className="py-1.5 pr-3 font-medium">Competitors on it</th>
                    <th className="py-1.5 font-medium">Cited for</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {b.targets.map((t) => (
                    <tr key={t.url}>
                      <td className="max-w-72 py-2 pr-3">
                        <div className="truncate font-medium">{t.title}</div>
                        <a className="block truncate text-xs text-indigo-700 hover:underline" href={`https://${t.url}`} target="_blank" rel="noreferrer">
                          {t.url}
                        </a>
                      </td>
                      <td className="tabular py-2 pr-3 whitespace-nowrap text-slate-700">
                        {t.answers} ({pct(t.share)})
                      </td>
                      <td className="py-2 pr-3">
                        <span className="flex flex-wrap gap-1">
                          {t.competitors.map((c) => (
                            <Badge key={c}>{c}</Badge>
                          ))}
                        </span>
                      </td>
                      <td className="max-w-64 py-2 text-xs text-slate-600">{t.prompts.slice(0, 2).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Brief: what these pages usually have</div>
              {b.brief.length ? (
                <ul className="space-y-1">
                  {b.brief.map((r) => (
                    <li key={r.feature} className="flex items-center justify-between gap-2">
                      <span className="text-slate-800">{r.label}</span>
                      <span className="tabular text-xs text-slate-500">
                        {pct(r.share.value)} · {r.level}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">Not enough of these pages could be read to say. See Patterns.</p>
              )}
              {b.prompts.length > 0 && (
                <>
                  <div className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Questions that cite this type most</div>
                  <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
                    {b.prompts.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Steps</div>
              <ol className="list-decimal space-y-0.5 pl-5 text-slate-700">
                {b.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">How we will know</div>
              <p className="text-slate-700">{b.kpi}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              disabled={!tasks || busy || fresh.length === 0}
              onClick={async () => {
                setBusy(true);
                await onCreate(fresh);
                setBusy(false);
              }}
            >
              <ListPlus className="h-4 w-4" />
              {fresh.length ? `Create ${fresh.length} task${fresh.length === 1 ? "" : "s"}` : "Tasks created"}
            </Button>
            <span className="text-xs text-slate-500">One task per target page (top five). Owners and status are set in the Tracker.</span>
          </div>
        </div>
      )}
    </Card>
  );
}
