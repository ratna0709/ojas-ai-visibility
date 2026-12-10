"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Target, FolderKanban, LayoutDashboard, LogOut, PlusCircle, Radar } from "lucide-react";
import { cx } from "./ui";

const NAV = [
  { href: "/projects", label: "My projects", icon: FolderKanban },
  { href: "/", label: "Single checks", icon: LayoutDashboard },
  { href: "/research/new", label: "New single check", icon: PlusCircle },
  { href: "/accuracy", label: "Accuracy review", icon: Target },
  { href: "/dictionary", label: "Website types", icon: BookOpen },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/login") return <main className="px-4 py-6">{children}</main>;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-slate-800 bg-slate-950 text-slate-300 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0">
        <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-white">
            <Radar className="h-4.5 w-4.5" />
          </span>
          <div>
            <div className="text-sm font-semibold text-white">Prompt Radar</div>
            <div className="text-[11px] text-slate-400">AI source intelligence</div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? path === "/" || path.startsWith("/research/") && !path.startsWith("/research/new") : path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cx(
                  "flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors",
                  active ? "bg-slate-800 text-white" : "hover:bg-slate-900 hover:text-white",
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>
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
          Team Hactiv8 · Prototype
          <br />
          Free tiers only (₹0)
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
