"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import type { Project } from "@/domain/projects/types";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    fetch("/api/projects", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setProjects)
      .catch(() => setProjects([]));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Each project tracks one client's brand on a schedule. Every check asks the same questions in fresh wording, so trends compare like with like without depending on one phrasing."
        actions={<LinkButton href="/projects/new">New project</LinkButton>}
      />
      {projects === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : projects.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-600">
          No projects yet. <Link className="font-medium text-indigo-600" href="/projects/new">Create the first one</Link>.
        </Card>
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Project</th>
                <th className="px-5 py-2 font-medium">Client</th>
                <th className="px-5 py-2 font-medium">Prompts</th>
                <th className="px-5 py-2 font-medium">Schedule</th>
                <th className="px-5 py-2 font-medium">Checks</th>
                <th className="px-5 py-2 font-medium">Next check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projects.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-medium">
                    <Link className="text-indigo-700 hover:underline" href={`/projects/${p.id}`}>{p.name}</Link>
                  </td>
                  <td className="px-5 py-3">{p.brands.find((b) => b.role === "client")?.name}</td>
                  <td className="tabular px-5 py-3">{p.topics.length} topics</td>
                  <td className="px-5 py-3">{p.paused ? <Badge tone="amber">Paused</Badge> : p.schedule === "off" ? "Manual" : p.schedule}</td>
                  <td className="tabular px-5 py-3">{p.checks}</td>
                  <td className="px-5 py-3 text-slate-600">{p.paused || p.schedule === "off" ? "—" : p.nextCheckAt ? when(p.nextCheckAt) : "after first check"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
