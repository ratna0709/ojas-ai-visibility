"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useStore } from "@/client/store";

export default function RunIndex() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { getRun, ready } = useStore();
  const run = getRun(id);
  useEffect(() => {
    if (!ready || !run) return;
    router.replace(`/research/${id}/${run.status === "complete" ? "results" : run.status === "draft" ? "prompts" : "run"}`);
  }, [ready, run, id, router]);
  return null;
}
