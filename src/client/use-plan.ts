"use client";

import { useCallback, useEffect, useState } from "react";
import type { Plan } from "@/domain/plan/types";
import type { PlanView } from "@/server/services/plan-service";

/** The run's plan from the server, with a save that replaces it. */
export function usePlan(runId: string) {
  const [view, setView] = useState<PlanView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/runs/${runId}/plan`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v) => live && setView(v))
      .catch(() => live && setError("Could not load the plan."));
    return () => {
      live = false;
    };
  }, [runId]);

  const save = useCallback(
    async (plan: Plan) => {
      setError("");
      const res = await fetch(`/api/runs/${runId}/plan`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(plan) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not save the plan.");
        return false;
      }
      setView((v) => (v ? { ...v, plan: body.plan ?? plan } : v));
      return true;
    },
    [runId],
  );
  return { view, plan: view?.plan ?? null, save, error };
}
