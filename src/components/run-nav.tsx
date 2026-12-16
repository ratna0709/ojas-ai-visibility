"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import type { Run } from "@/domain/types";
import { cx } from "./ui";
import { STEP_BRIEFS } from "./briefs";

export const STEPS = [
  { slug: "prompts", label: "Prompts" },
  { slug: "run", label: "Run" },
  { slug: "results", label: "Results" },
  { slug: "opportunities", label: "Opportunities" },
  { slug: "citation-intelligence", label: "Citation intelligence" },
  { slug: "action-plan", label: "Action plan" },
  { slug: "pitch-deck", label: "Pitch deck" },
];

export const stepReached = (run: Run, slug: string) => (slug === "prompts" ? true : slug === "run" ? run.status !== "draft" : run.status === "complete");

export function RunNav({ run }: { run: Run }) {
  const path = usePathname();
  const reached = (slug: string) => stepReached(run, slug);
  const current = STEPS.find((s) => path.endsWith("/" + s.slug));
  const doneUpTo = run.status === "complete" ? 3 : run.status === "draft" ? 0 : 1;
  const chip = (state: "on" | "done" | "todo", n: number | null) => (
    <i
      className={cx(
        "grid h-[22px] w-[22px] place-items-center rounded-full text-xs not-italic",
        state === "on"
          ? "bg-[#2b7a91] text-white"
          : state === "done"
            ? "bg-emerald-100 text-emerald-700"
            : "bg-slate-100 text-slate-500",
      )}
    >
      {state === "done" ? <Check className="h-3 w-3" /> : n}
    </i>
  );
  return (
    <div className="space-y-2">
      <nav className="-mb-px flex gap-1 overflow-x-auto border-b border-slate-200/80">
        <span className="flex min-h-11 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-semibold text-slate-400">
          {chip("done", null)}Setup
        </span>
        {STEPS.map((s, i) => {
          const href = `/research/${run.id}/${s.slug}`;
          const active = path === href;
          const ok = reached(s.slug);
          const state = active ? "on" : i < doneUpTo ? "done" : "todo";
          return (
            <span key={s.slug} className="contents">
              {i === 3 && <span className="my-2.5 w-px bg-slate-200/80" />}
              <Link
                href={ok ? href : "#"}
                aria-disabled={!ok}
                className={cx(
                  "flex min-h-11 items-center gap-2 whitespace-nowrap border-b-[3px] px-3.5 text-sm font-semibold transition-colors",
                  active ? "border-[#2b7a91] text-slate-900" : "border-transparent",
                  !active && (ok ? "text-slate-500 hover:text-slate-900" : "pointer-events-none text-slate-300"),
                )}
              >
                {chip(state, i + 2)}
                {s.label}
              </Link>
            </span>
          );
        })}
      </nav>
      {current && STEP_BRIEFS[current.slug] && <p className="px-1 pt-1 text-xs text-slate-500">{STEP_BRIEFS[current.slug]}</p>}
    </div>
  );
}

/** Back / Next at the foot of every step, like a guided flow. */
export function StepFooter({ run }: { run: Run }) {
  const path = usePathname();
  const i = STEPS.findIndex((s) => path.endsWith("/" + s.slug));
  if (i < 0) return null;
  const prev = STEPS[i - 1];
  const next = STEPS[i + 1];
  const nextOk = next && stepReached(run, next.slug);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 pt-5">
      {prev ? (
        <Link
          href={`/research/${run.id}/${prev.slug}`}
          className="rounded-full border border-slate-200 bg-white/80 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white"
        >
          ← {prev.label}
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        nextOk ? (
          <Link
            href={`/research/${run.id}/${next.slug}`}
            className="rounded-full bg-gradient-to-r from-[#2b7a91] to-[#348ba3] px-5 py-2 text-sm font-medium text-white shadow-sm hover:from-[#23677c] hover:to-[#2b7a91]"
          >
            {next.label} →
          </Link>
        ) : (
          <span className="text-xs text-slate-500">{next.label} unlocks when this step is done</span>
        )
      ) : (
        <Link
          href="/"
          className="rounded-full bg-gradient-to-r from-[#2b7a91] to-[#348ba3] px-5 py-2 text-sm font-medium text-white shadow-sm hover:from-[#23677c] hover:to-[#2b7a91]"
        >
          Back to dashboard
        </Link>
      )}
    </div>
  );
}
