"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card, cx } from "@/components/ui";
import { Dots, Track, prioOf } from "@/components/viz";
import { useResponses, useStore } from "@/client/store";
import { runView } from "@/domain/analytics/run-view";
import type { Platform } from "@/domain/types";

export default function OpportunitiesPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const v = useMemo(() => runView(rs, run), [rs, run]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState<Record<number, boolean>>({});
  const [pf, setPf] = useState<Platform | "">("");
  const w = useMemo(() => (pf ? runView(rs.filter((r) => r.platform === pf), run) : v), [pf, rs, run, v]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Opportunities appear when collection is complete.</p>;
  if (!v.answers) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  const top = v.groups[0];
  const next = v.groups[1];
  const all = v.sourcedPlatforms;
  const N = all.length;
  const platSorted = [...v.plat].sort((a, b) => b.rivals - a.rivals);
  const isOpen = (gid: string, i: number) => open[gid] ?? i === 0;

  const questions = [
    {
      tag: "Competitor lead",
      cls: "bg-rose-50 text-rose-700",
      ask: "Which platforms cite competitors more frequently?",
      ans: platSorted[0]
        ? `${platSorted[0].platform}${platSorted[1] ? ` and ${platSorted[1].platform}` : ""}. They name a competitor in ${platSorted[0].rivals}%${platSorted[1] ? ` and ${platSorted[1].rivals}%` : ""} of answers; ${v.client.name} appears in ${platSorted[0].client}%${platSorted[1] ? ` and ${platSorted[1].client}%` : ""}.`
        : "No platform answers yet.",
      viz: platSorted.map((p) => (
        <div key={p.platform} className="grid grid-cols-[96px_minmax(0,1fr)_44px] items-center gap-2 py-1 text-[13px]">
          <span className="truncate">{p.platform}</span>
          <Track value={p.rivals} max={100} />
          <b className="text-right">{p.rivals}%</b>
        </div>
      )),
      det: (
        <table className="w-full text-[13px]">
          <thead className="text-left text-xs text-slate-500">
            <tr><th className="py-1.5">Platform</th><th>Rivals named</th><th>{v.client.name} named</th><th>Top rival</th></tr>
          </thead>
          <tbody>
            {platSorted.map((p) => (
              <tr key={p.platform} className="border-t border-slate-100"><td className="py-1.5">{p.platform}</td><td>{p.rivals}%</td><td>{p.client}%</td><td>{p.topRival}</td></tr>
            ))}
          </tbody>
        </table>
      ),
    },
    {
      tag: "Repeat influencers",
      cls: "bg-amber-50 text-amber-700",
      ask: "Which domains repeatedly influence answers in this category?",
      ans:
        N < 2
          ? `Only ${all[0] ?? "one platform"} returned source links in this check, so no domain can repeat across platforms yet. Its most cited: ${top?.domains.slice(0, 3).map((d) => d.domain).join(", ") || "none"}.`
          : v.repeat.length
            ? `${v.repeat.length} domains are cited on ${v.repeatMin} or more of the ${N} platforms that give sources. Top: ${v.repeat.slice(0, 3).map((d) => d.domain).join(", ")}.`
            : `No domain is cited on ${v.repeatMin}+ platforms: each AI relies on different sites.`,
      viz: (N < 2 ? (top?.domains ?? []) : v.repeat).slice(0, 5).map((d) => (
        <div key={d.domain} className="grid grid-cols-[minmax(0,1fr)_auto_40px] items-center gap-2 py-1 text-[13px]">
          <span className="truncate">{d.domain}</span>
          <Dots on={d.platforms} all={all} />
          <b className="text-right">{N < 2 ? d.citations : `${d.platforms.length}/${N}`}</b>
        </div>
      )),
      det: (
        <table className="w-full text-[13px]">
          <thead className="text-left text-xs text-slate-500">
            <tr><th className="py-1.5">Domain</th><th>Type</th><th>Citations</th><th>Platforms</th></tr>
          </thead>
          <tbody>
            {(N < 2 ? v.groups.flatMap((g) => g.domains).sort((a, b) => b.citations - a.citations).slice(0, 12) : v.repeat).map((d) => (
              <tr key={d.domain} className="border-t border-slate-100"><td className="py-1.5">{d.domain}</td><td>{d.type}</td><td>{d.citations}</td><td>{d.platforms.length}/{N}</td></tr>
            ))}
          </tbody>
        </table>
      ),
    },
    {
      tag: "Citation gaps",
      cls: "bg-slate-100 text-slate-600",
      ask: "Which customer questions have the largest citation gaps?",
      ans: v.gaps[0] ? `On "${v.gaps[0].prompt}", ${v.gaps[0].rivals} of ${v.gaps[0].answers} answers name a competitor and ${v.gaps[0].client} name ${v.client.name}.` : `No question names a competitor more often than ${v.client.name}.`,
      viz: v.gaps.slice(0, 4).map((g) => (
        <div key={g.prompt} className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-[13px] last:border-0">
          <span className="line-clamp-2">{g.prompt}</span>
          <b className="text-rose-700">−{g.rivals - g.client}</b>
        </div>
      )),
      det: (
        <table className="w-full text-[13px]">
          <thead className="text-left text-xs text-slate-500">
            <tr><th className="py-1.5">Customer question</th><th>Rival answers</th><th>{v.client.name} answers</th></tr>
          </thead>
          <tbody>
            {v.gaps.map((g) => (
              <tr key={g.prompt} className="border-t border-slate-100"><td className="py-1.5">{g.prompt}</td><td>{g.rivals}/{g.answers}</td><td>{g.client}/{g.answers}</td></tr>
            ))}
          </tbody>
        </table>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      {top ? (
        <div className="grid gap-6 rounded-2xl bg-slate-900 p-7 text-white lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div>
            <h2 className="text-2xl font-bold leading-tight">
              {top.short} sites shape {top.share}% of what AI cites for {run.setup.keywords[0]}, and {v.client.name} {top.clientCites ? `appears in only ${top.clientCites} of them` : "appears in none of them"}.
            </h2>
            <p className="mt-2.5 text-slate-300">
              {top.platforms.length} of {N} platforms that give sources cite {top.short.toLowerCase()} sites. Earning a place on {top.domains.length} of them is the fastest route into AI answers.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`#g-${top.id}`} onClick={() => setOpen((o) => ({ ...o, [top.id]: true }))} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold hover:bg-indigo-500">
                Show {top.short.toLowerCase()} targets
              </a>
              <Link href={`/research/${run.id}/action-plan`} className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-semibold hover:bg-slate-800">
                Go to action plan
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              [`${top.share}%`, `of all citations are ${top.short.toLowerCase()}`, true],
              [`${top.platforms.length} / ${N}`, `platforms cite ${top.short.toLowerCase()}`, false],
              [`${top.clientCites}`, `${top.short.toLowerCase()} citations feature ${v.client.name}`, true],
              [next ? `${next.share}%` : "—", next ? `next best: ${next.short.toLowerCase()}` : "no other type", false],
            ].map(([b, s, r]) => (
              <div key={String(s)} className="rounded-xl bg-slate-800 p-3.5">
                <b className={cx("block text-2xl", r ? "text-rose-300" : "text-white")}>{b}</b>
                <span className="text-xs text-slate-400">{s}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Card className="p-5 text-sm text-slate-600">No source links in this check yet. Import ChatGPT or Perplexity answers with their links to see where AI gets its answers.</Card>
      )}

      <section>
        <h2 className="text-xl font-bold">Three questions, answered</h2>
        <p className="mb-4 text-sm text-slate-500">Each card gives the answer first. Open it for the evidence.</p>
        <div className="grid gap-4 lg:grid-cols-3">
          {questions.map((x, i) => (
            <Card key={x.tag} className="flex flex-col gap-3 p-5">
              <span className={cx("self-start rounded-full px-2.5 py-1 text-xs font-semibold", x.cls)}>{x.tag}</span>
              <div className="text-sm font-semibold text-slate-500">{x.ask}</div>
              <div className="text-base font-bold leading-snug">{x.ans}</div>
              <div>{x.viz}</div>
              {q[i] && <div className="border-t border-slate-100 pt-2.5">{x.det}</div>}
              <button className="mt-auto py-1.5 text-left text-sm font-semibold text-indigo-700" onClick={() => setQ((o) => ({ ...o, [i]: !o[i] }))}>
                {q[i] ? "Hide evidence ↑" : "Show evidence ↓"}
              </button>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-xl font-bold">Where to win, in priority order</h2>
        <p className="mb-3 text-sm text-slate-500">Source types ranked by priority score: citation share × platform reach × how absent {v.client.name} is. Open a row for the sites to target.</p>
        <div className="mb-4 flex flex-wrap gap-2">
          {(["", ...all] as (Platform | "")[]).map((p) => (
            <button key={p || "all"} onClick={() => setPf(p)} className={cx("rounded-full border px-3 py-1 text-sm font-semibold", pf === p ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>
              {p || "All platforms"}
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          {!w.groups.length && <Card className="px-5 py-3.5 text-sm text-slate-600">{pf} returned no source links in this check.</Card>}
          {w.groups.map((g, i) => {
            const p = prioOf(i);
            const o = isOpen(g.id, i);
            return (
              <Card key={g.id} id={`g-${g.id}`} className="overflow-hidden">
                <button className="grid w-full grid-cols-[56px_minmax(0,1.3fr)_minmax(0,1.2fr)_100px_120px_32px] items-center gap-4 px-5 py-4 text-left hover:bg-slate-50 max-md:grid-cols-[48px_minmax(0,1fr)_32px]" onClick={() => setOpen((s) => ({ ...s, [g.id]: !o }))}>
                  <span className="font-bold text-indigo-700">P{i + 1}<small className="block text-xs font-medium text-slate-500">score {g.score}</small></span>
                  <span>
                    <span className="block font-semibold">{g.name}</span>
                    <span className={cx("mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", p.cls)}>{p.label}</span>
                  </span>
                  <span className="max-md:hidden">
                    <span className="mb-1 flex justify-between text-[13px]"><b>{g.share}%</b><span className="text-slate-500">{g.citations} citations</span></span>
                    <Track value={g.share} max={w.groups[0].share} />
                  </span>
                  <span className="max-md:hidden"><Dots on={g.platforms} all={all} /><span className="block text-xs text-slate-500">{g.platforms.length} of {N}</span></span>
                  <span className={cx("text-sm font-semibold max-md:hidden", g.clientCites ? "text-emerald-700" : "text-rose-700")}>{g.clientCites ? `${g.clientCites} with ${v.client.name}` : "Not present"}</span>
                  <ChevronDown className={cx("h-5 w-5 text-slate-400 transition-transform", o && "rotate-180")} />
                </button>
                {o && (
                  <div className="overflow-x-auto border-t border-slate-100 px-5 pb-4">
                    <p className="mb-1 mt-2.5 text-xs text-slate-500">{g.domains.length} sites, most-cited first. &quot;Rivals&quot; are tracked competitors those pages already feature.</p>
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-slate-500">
                        <tr><th className="py-2">Website</th><th>Citations</th><th>Platforms</th><th>Prompts that cited it</th><th>{v.client.name} present</th><th>Rivals featured</th><th>Suggested angle</th></tr>
                      </thead>
                      <tbody>
                        {g.domains.slice(0, 15).map((d) => (
                          <tr key={d.domain} className="border-t border-slate-100 align-top">
                            <td className="py-2 font-semibold">{d.domain}</td>
                            <td>{d.citations}</td>
                            <td><Dots on={d.platforms} all={all} /></td>
                            <td className="min-w-[220px]">
                              <details className="text-xs text-slate-600">
                                <summary className="cursor-pointer font-semibold text-indigo-700">{d.prompts} prompt{d.prompts > 1 ? "s" : ""}</summary>
                                <ul className="mt-1.5 list-disc space-y-1 pl-4">{d.promptTexts.map((t) => <li key={t}>{t}</li>)}</ul>
                              </details>
                            </td>
                            <td className={d.clientPresent ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>{d.clientPresent ? "Yes" : "No"}</td>
                            <td>{d.rivals.join(", ") || "—"}</td>
                            <td className="text-slate-600">{g.angle}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
          <Card className="px-5 py-3.5 text-sm">
            <b>Your own site:</b>{" "}
            <span className="text-slate-600">
              {v.client.domain} is cited {v.own.citations} times{v.citations ? ` (${Math.round((v.own.citations / v.citations) * 1000) / 10}%)` : ""}
              {v.own.platforms.length ? ` on ${v.own.platforms.join(" and ")}` : ""}. It is the landing place for every action above, so it appears in the plan as an enabler.
            </span>
          </Card>
        </div>
      </section>
    </div>
  );
}
