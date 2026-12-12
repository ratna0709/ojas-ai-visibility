"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Info, LayoutDashboard, LogOut, Target } from "lucide-react";
import { useStore } from "@/client/store";
import { cx } from "./ui";


export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { runs } = useStore();
  // The steps follow the analysis you are in, or your latest one.
  const runId = /^\/research\/(?!new)([^/]+)/.exec(path)?.[1];
  const recent = [...runs].filter((r) => !r.isDemo).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).slice(0, 5);
  const run = runs.find((r) => r.id === runId) ?? recent[0];
  if (path === "/login") return <main className="px-4 py-6">{children}</main>;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-slate-800 bg-slate-950 text-slate-300 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0">
        <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ojas-mark.png" alt="" className="h-10 w-10 shrink-0 rounded-full" />
          <div>
            <div className="bg-gradient-to-r from-white via-indigo-100 to-sky-300 bg-clip-text text-lg font-bold tracking-[0.18em] text-transparent">OJAS</div>
            <div className="text-[11px] text-slate-400">AI Visibility Intelligence</div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
          {[
            { href: "/", label: "Dashboard", icon: LayoutDashboard, active: path === "/" || path.startsWith("/research/new") },
            { href: run ? `/research/${run.id}/${run.status === "complete" ? "opportunities" : run.status === "draft" ? "prompts" : "run"}` : "/research/new", label: "Current run", icon: Target, active: !!runId },
            { href: "/glossary", label: "Glossary", icon: BookOpen, active: path.startsWith("/glossary") },
            { href: "/about", label: "About OJAS", icon: Info, active: path.startsWith("/about") },
          ].map(({ href, label, icon: Icon, active }) => (
            <Link
              key={label}
              href={href}
              className={cx(
                "flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-slate-800 text-white shadow-[inset_3px_0_0_#6366f1]" : "text-slate-300 hover:bg-slate-800 hover:text-white",
              )}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </Link>
          ))}
        </nav>
        {recent.length > 0 && (
          <div className="hidden px-3 pt-5 lg:block">
            <div className="px-3 pb-1 text-xs text-slate-500">Recent runs</div>
            {recent.map((r) => (
              <Link
                key={r.id}
                href={`/research/${r.id}/${r.status === "complete" ? "opportunities" : r.status === "draft" ? "prompts" : "run"}`}
                className={cx("block truncate rounded-md px-3 py-2 text-[13px] hover:bg-slate-800", r.id === runId ? "text-white" : "text-slate-400")}
                title={r.setup.name}
              >
                {r.setup.name}
              </Link>
            ))}
          </div>
        )}
        <div className="mt-auto hidden px-5 py-5 text-[11px] leading-relaxed text-slate-500 lg:absolute lg:bottom-0 lg:block">
          <button
            className="mb-2 flex items-center gap-1.5 hover:text-slate-300"
            onClick={async () => {
              await fetch("/api/auth", { method: "DELETE" });
              window.location.href = "/login";
            }}
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
          Discover where you stand, and where you need to be.
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
