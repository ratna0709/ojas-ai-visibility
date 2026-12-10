"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import type { Run } from "@/domain/types";
import { cx } from "./ui";
import { STEP_BRIEFS } from "./briefs";

const STEPS = [
  { slug: "prompts", label: "Prompts" },
  { slug: "run", label: "Collect" },
  { slug: "results", label: "Results" },
  { slug: "opportunities", label: "Opportunities" },
  { slug: "patterns", label: "Patterns" },
  { slug: "execution", label: "Execution" },
  { slug: "projection", label: "Projection" },
  { slug: "tracker", label: "Tracker" },
  { slug: "summary", label: "Summary" },
  { slug: "compare", label: "Compare" },
  { slug: "review", label: "Review" },
];

export function RunNav({ run }: { run: Run }) {
  const path = usePathname();
  const reached = (slug: string) => {
    if (slug === "prompts") return true;
    if (slug === "run") return run.status !== "draft";
    return run.status === "complete";
  };
  const current = STEPS.find((s) => path.endsWith("/" + s.slug));
  return (
    <div className="space-y-2">
    <nav className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {STEPS.map((s, i) => {
        const href = `/research/${run.id}/${s.slug}`;
        const active = path === href;
        const ok = reached(s.slug);
        const done = ok && STEPS.findIndex((x) => path.endsWith(x.slug)) > i;
        return (
          <Link
            key={s.slug}
            href={ok ? href : "#"}
            aria-disabled={!ok}
            className={cx(
              "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors",
              active ? "bg-indigo-600 text-white" : ok ? "text-slate-700 hover:bg-slate-100" : "cursor-not-allowed text-slate-400",
            )}
          >
            <span
              className={cx(
                "grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold",
                active ? "bg-white/20" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100",
              )}
            >
              {done ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            {s.label}
          </Link>
        );
      })}
    </nav>
    {current && STEP_BRIEFS[current.slug] && <p className="px-1 text-xs text-slate-500">{STEP_BRIEFS[current.slug]}</p>}
    </div>
  );
}
