"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Prompt, Response, Run, ResearchSetup, TemplateVersion } from "@/domain/types";
import type { Palette } from "@/domain/prompts/ecosystem";

/**
 * Client view of the server-side run store (/api/runs). Every user sees the same runs,
 * and collection happens on the server, so closing the tab does not stop a run.
 */
interface Store {
  runs: Run[];
  ready: boolean;
  getRun: (id: string) => Run | undefined;
  createRun: (setup: ResearchSetup, templateVersion?: TemplateVersion) => Promise<Run>;
  updateRun: (id: string, patch: Partial<Run>) => Promise<void>;
  updatePrompts: (id: string, prompts: Prompt[]) => Promise<void>;
  regeneratePrompts: (id: string, version?: TemplateVersion, palette?: Palette) => Promise<void>;
  deleteRun: (id: string) => Promise<void>;
  resetDemo: () => Promise<void>;
  refreshRun: (id: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  if (!res.ok) {
    // Show the server's own reason (for example a missing field) when it gives one.
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ? String(body.error) : `${init?.method ?? "GET"} ${url}: ${res.status}`);
  }
  return res.json();
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      setRuns(await api<Run[]>("/api/runs"));
    } catch {
      /* signed out or offline: the page shows an empty list */
    } finally {
      setReady(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const put = useCallback((run: Run) => setRuns((rs) => (rs.some((r) => r.id === run.id) ? rs.map((r) => (r.id === run.id ? run : r)) : [...rs, run])), []);
  const getRun = useCallback((id: string) => runs.find((r) => r.id === id), [runs]);

  const createRun = useCallback(
    async (setup: ResearchSetup, templateVersion?: TemplateVersion) => {
      const run = await api<Run>("/api/runs", { method: "POST", body: JSON.stringify({ setup, templateVersion }) });
      put(run);
      return run;
    },
    [put],
  );

  const patch = useCallback(async (id: string, body: object) => put(await api<Run>(`/api/runs/${id}`, { method: "PATCH", body: JSON.stringify(body) })), [put]);
  const updateRun = useCallback((id: string, p: Partial<Run>) => patch(id, { status: p.status, prompts: p.prompts }), [patch]);
  const updatePrompts = useCallback((id: string, prompts: Prompt[]) => patch(id, { prompts }), [patch]);
  const regeneratePrompts = useCallback((id: string, version?: TemplateVersion, palette?: Palette) => patch(id, { regenerate: { version, palette } }), [patch]);
  const refreshRun = useCallback(async (id: string) => put(await api<Run>(`/api/runs/${id}`)), [put]);

  const deleteRun = useCallback(async (id: string) => {
    await api(`/api/runs/${id}`, { method: "DELETE" });
    setRuns((rs) => rs.filter((r) => r.id !== id || r.isDemo));
  }, []);
  const resetDemo = useCallback(async () => {
    await api("/api/demo", { method: "POST" });
    await load();
  }, [load]);

  const value = useMemo(
    () => ({ runs, ready, getRun, createRun, updateRun, updatePrompts, regeneratePrompts, deleteRun, resetDemo, refreshRun }),
    [runs, ready, getRun, createRun, updateRun, updatePrompts, regeneratePrompts, deleteRun, resetDemo, refreshRun],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

const responseCache = new Map<string, Response[]>();

/** Stored responses for a run, fetched from the server once it is complete. */
export function useResponses(run: Run | undefined): Response[] {
  const key = run && run.status === "complete" ? run.id : null;
  const [data, setData] = useState<Response[]>(() => (key && responseCache.get(key)) || []);
  useEffect(() => {
    if (!key) return setData([]);
    const hit = responseCache.get(key);
    if (hit) return setData(hit);
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Right after a check completes, a server instance can still return nothing:
    // never cache an empty list, and ask again a few times before showing zeros.
    const load = (tries: number) =>
      api<Response[]>(`/api/runs/${key}/responses`)
        .then((rs) => {
          if (rs.length) responseCache.set(key, rs);
          if (live) setData(rs);
          if (!rs.length && tries > 0 && live) timer = setTimeout(() => load(tries - 1), 3000);
        })
        .catch(() => {
          if (tries > 0 && live) timer = setTimeout(() => load(tries - 1), 3000);
        });
    load(4);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]);
  return data;
}
