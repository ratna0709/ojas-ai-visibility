"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RunNav, StepFooter } from "@/components/run-nav";
import { Badge, DemoBanner, LinkButton } from "@/components/ui";
import { useStore } from "@/client/store";

export default function RunLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { getRun, ready, refreshRun } = useStore();
  const run = getRun(id);
  // A check started after the app loaded is not in the list yet: fetch it once.
  const [looked, setLooked] = useState(false);
  // The demo notice shows only for demo checks, or when the whole app runs in demo mode.
  const [demoMode, setDemoMode] = useState(false);
  useEffect(() => {
    fetch("/api/capabilities")
      .then((r) => r.json())
      .then((c) => setDemoMode(c.mode !== "live"))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (ready && !run && !looked) refreshRun(id).catch(() => {}).finally(() => setLooked(true));
  }, [ready, run, looked, id, refreshRun]);

  if (!ready || (!run && !looked)) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;
  if (!run)
    return (
      <div className="py-20 text-center">
        <p className="text-slate-600">This research run does not exist.</p>
        <LinkButton href="/" className="mt-4">
          Back to runs
        </LinkButton>
      </div>
    );

  const client = run.setup.brands.find((b) => b.role === "client");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 text-[13.5px] text-slate-500">
        <span>
          <Link href="/" className="hover:text-slate-900">Dashboard</Link> › <b className="text-slate-900">{run.setup.name}</b>
        </span>
        <Badge tone={run.status === "complete" ? "green" : run.status === "draft" ? "amber" : "sky"}>
          ● {run.status === "complete" ? "Run complete" : run.status === "draft" ? "Prompts to review" : "Collecting"}
        </Badge>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold leading-tight">{client ? `${client.name}: ${run.setup.keywords[0]}` : run.setup.name}</h1>
          <div className="mt-2.5 flex flex-wrap gap-2 text-[13px] text-slate-500">
            {[client?.domain, `${run.prompts.length} prompts × ${run.setup.platforms.length} platforms`, run.setup.market, `Run ${new Date(run.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`]
              .filter(Boolean)
              .map((m) => (
                <span key={m} className="rounded-full border border-slate-200 bg-white px-3 py-1">{m}</span>
              ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton variant="secondary" href="/glossary">How metrics work</LinkButton>
          {run.status === "complete" && <LinkButton href={`/research/${run.id}/pitch-deck`}>Build pitch deck</LinkButton>}
        </div>
      </div>
      <RunNav run={run} />
      {(run.isDemo || demoMode) && <DemoBanner />}
      {children}
      <StepFooter run={run} />
    </div>
  );
}
