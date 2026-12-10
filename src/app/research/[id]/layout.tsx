"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RunNav } from "@/components/run-nav";
import { Badge, DemoBanner, LinkButton, PageHeader } from "@/components/ui";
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
      <PageHeader
        eyebrow={run.projectId ? <Link href={`/projects/${run.projectId}`}>Project check #{run.checkNo}</Link> : "Research run"}
        title={run.setup.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="indigo">{run.setup.market}</Badge>
            <Badge>{run.setup.platforms.length} platforms</Badge>
            <Badge>{run.prompts.length} prompts</Badge>
            {client && <Badge tone="sky">Client: {client.name}</Badge>}
          </span>
        }
      />
      <RunNav run={run} />
      {(run.isDemo || demoMode) && <DemoBanner />}
      {children}
    </div>
  );
}
