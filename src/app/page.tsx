"use client";

import Link from "next/link";
import { ArrowRight, PlusCircle, Trash2 } from "lucide-react";
import { Badge, Button, Card, LinkButton, PageHeader } from "@/components/ui";
import { useStore } from "@/client/store";
import type { RunStatus } from "@/domain/types";

const STATUS: Record<RunStatus, { label: string; tone: "slate" | "amber" | "sky" | "green"; next: string }> = {
  draft: { label: "Prompts to review", tone: "amber", next: "prompts" },
  "prompts-approved": { label: "Ready to collect", tone: "sky", next: "run" },
  collecting: { label: "Collecting", tone: "sky", next: "run" },
  complete: { label: "Complete", tone: "green", next: "results" },
};

export default function Home() {
  const { runs, ready, deleteRun } = useStore();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Single checks"
        description="See which sources AI platforms cite for each type of customer question, where your client is missing, and what to do first."
        actions={
          <LinkButton href="/research/new">
            <PlusCircle className="h-4 w-4" /> New research
          </LinkButton>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["1", "Enter 5 keywords", "The intent ecosystem writes 25 natural prompts across 5 intents."],
          ["2", "Collect from 6 AI platforms", "Gemini, AI Overview, AI Mode and Copilot run automatically; ChatGPT and Perplexity by one-click capture."],
          ["3", "Act on evidence", "Ranked opportunities with the exact answers and URLs behind each one."],
        ].map(([n, t, d]) => (
          <Card key={n} className="p-5">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700">{n}</span>
            <h3 className="mt-3 text-sm font-semibold">{t}</h3>
            <p className="mt-1 text-sm text-slate-600">{d}</p>
          </Card>
        ))}
      </div>

      <Card>
        <div className="border-b border-slate-100 px-5 py-4 text-sm font-semibold">All runs</div>
        {!ready ? (
          <div className="h-24 animate-pulse" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {runs.map((r) => {
              const s = STATUS[r.status];
              const client = r.setup.brands.find((b) => b.role === "client");
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/research/${r.id}/${s.next}`} className="font-medium text-slate-900 hover:text-indigo-600">
                        {r.setup.name}
                      </Link>
                      {r.isDemo && <Badge tone="amber">Demo data</Badge>}
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-500">
                      {r.setup.keywords.join(" · ")} — {r.setup.market}
                      {client ? ` — client ${client.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!r.isDemo && (
                      <Button variant="ghost" aria-label="Delete run" onClick={() => deleteRun(r.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    <LinkButton variant="secondary" href={`/research/${r.id}/${s.next}`}>
                      Open <ArrowRight className="h-4 w-4" />
                    </LinkButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
