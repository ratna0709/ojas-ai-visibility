"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { Delta, Gauge } from "@/components/visibility";
import type { Rate } from "@/domain/analytics/stats";
import type { Project } from "@/domain/projects/types";

interface Summary {
  project: Project;
  score: number | null;
  visibility: Rate | null;
  change: number | null;
  changeReal: boolean;
  mentions: number;
  citations: number;
  answers: number;
  collecting: boolean;
  byPlatform: { platform: string; score: number }[];
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—");

export default function ProjectsPage() {
  const [list, setList] = useState<Summary[] | null>(null);
  useEffect(() => {
    fetch("/api/projects/summary", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setList)
      .catch(() => setList([]));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Each project tracks one client's AI visibility on a schedule. The score is the share of AI answers that name the client, from the latest check."
        actions={<LinkButton href="/projects/new">New project</LinkButton>}
      />
      {list === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : list.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-600">
          No projects yet. <Link className="font-medium text-indigo-600" href="/projects/new">Create the first one</Link>.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => {
            const p = s.project;
            const client = p.brands.find((b) => b.role === "client");
            return (
              <Link key={p.id} href={`/projects/${p.id}`} className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400">
                <Card className="h-full p-5 transition hover:border-indigo-300 hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900">{p.name}</div>
                      <div className="truncate text-xs text-slate-500">
                        {client?.domain} · {p.keyword ? `“${p.keyword}”` : `${p.topics.length} topics`} · {p.market}
                      </div>
                    </div>
                    {p.paused ? <Badge tone="amber">Paused</Badge> : s.collecting ? <Badge tone="sky">Collecting</Badge> : null}
                  </div>
                  <div className="mt-3 flex items-center gap-4">
                    <Gauge score={s.score} rate={s.visibility} size={120} />
                    <div className="space-y-1 text-sm">
                      <div>
                        <span className="tabular font-semibold">{s.mentions}</span> <span className="text-slate-500">mentions</span>
                      </div>
                      <div>
                        <span className="tabular font-semibold">{s.citations}</span> <span className="text-slate-500">citations</span>
                      </div>
                      <Delta value={s.change} real={s.changeReal} />
                    </div>
                  </div>
                  {s.byPlatform.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {s.byPlatform.slice(0, 4).map((x) => (
                        <li key={x.platform} className="flex items-center gap-2 text-xs">
                          <span className="w-28 truncate text-slate-600">{x.platform}</span>
                          <span className="h-1.5 flex-1 rounded-full bg-slate-100">
                            <span className="block h-1.5 rounded-full bg-indigo-500" style={{ width: `${x.score}%` }} />
                          </span>
                          <span className="tabular w-8 text-right text-slate-600">{x.score}%</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                    {p.checks} checks · {s.answers} answers · next {p.paused || p.schedule === "off" ? "manual" : when(p.nextCheckAt)}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
