"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Target, FolderKanban, LayoutDashboard, LogOut, PlusCircle } from "lucide-react";
import { OjasMark } from "./ojas-logo";
import { cx } from "./ui";

const NAV = [
  { href: "/projects", label: "My Projects", icon: FolderKanban },
  { href: "/", label: "AI Visibility Checks", icon: LayoutDashboard },
  { href: "/research/new", label: "New AI Check", icon: PlusCircle },
  { href: "/accuracy", label: "Accuracy & Validation", icon: Target },
  { href: "/dictionary", label: "Website Categories", icon: BookOpen },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/login") return <main className="px-4 py-6">{children}</main>;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-slate-800 bg-slate-950 text-slate-300 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0">
        <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
          <OjasMark className="h-10 w-10 shrink-0 drop-shadow-[0_0_10px_rgba(129,140,248,0.55)]" />
          <div>
            <div className="bg-gradient-to-r from-white via-indigo-100 to-sky-300 bg-clip-text text-lg font-bold tracking-[0.18em] text-transparent">OJAS</div>
            <div className="text-[11px] text-slate-400">AI Visibility Intelligence</div>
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
