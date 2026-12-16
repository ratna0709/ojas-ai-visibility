"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowRight, Lock } from "lucide-react";
import { Button, inputCls } from "@/components/ui";
import { OjasMark } from "@/components/ojas-logo";
import { OjasBackdrop } from "@/components/ojas-backdrop";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (!res.ok) return setError("Wrong password");
    window.location.href = next.startsWith("/") && !next.startsWith("//") ? next : "/";
    router.refresh();
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Background compass & wave ribbons */}
      <OjasBackdrop className="absolute -left-24 top-1/2 w-[900px] max-w-none -translate-y-1/2 opacity-80" />

      <div className="relative z-10 grid w-full max-w-5xl items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Left brand showcase */}
        <div className="text-center lg:pl-6 lg:text-left">
          <div className="inline-flex items-center gap-3.5">
            <OjasMark className="h-14 w-14" />
            <span className="text-4xl font-bold tracking-[0.22em] text-slate-900">OJAS</span>
          </div>
          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-800 sm:text-3xl">
            Omnichannel Judgment
            <br />
            with AI Search
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-600 lg:mx-0 mx-auto">
            Discover Where You Stand and Where You Need To Be.
          </p>
        </div>

        {/* Right frosted sign-in card */}
        <div className="mx-auto w-full max-w-md rounded-3xl border border-white/90 bg-white/85 p-8 shadow-[0_20px_60px_-15px_rgba(20,62,80,0.16)] backdrop-blur-xl">
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Welcome Back!</h2>
            <p className="mt-1.5 text-sm text-slate-500">Sign in to continue your journey</p>
          </div>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Team Password</span>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  autoFocus
                  placeholder="Enter team password"
                  className={inputCls + " h-11 pl-10"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </label>

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 ring-1 ring-rose-200/70">
                {error}
              </p>
            )}

            <Button type="submit" disabled={busy || !password} className="h-11 w-full justify-center text-sm font-semibold">
              {busy ? "Signing in…" : "Sign In"}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <p className="mt-7 text-center text-xs font-medium text-slate-400">Powered by OJAS</p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
