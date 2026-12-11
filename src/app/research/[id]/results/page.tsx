"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader, Stat, cx, inputCls, pct } from "@/components/ui";
import { answered, brandRates, heatmap, inSlice, sourceStats, topDomains } from "@/domain/analytics/analytics";
import { useResponses, useStore } from "@/client/store";
import { brandMetrics } from "@/domain/analytics/brand-metrics";
import { citedPages } from "@/domain/analytics/cited-pages";
import { CHANNEL_HINT, channelStats } from "@/domain/analytics/channels";
import { untrackedBrands } from "@/domain/analytics/untracked-brands";
import { reliable, type Rate } from "@/domain/analytics/stats";
import { PLATFORM_INFO } from "@/domain/platforms";
import { SOURCE_TYPES, type Platform } from "@/domain/types";

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const all = useResponses(run);
  const [platform, setPlatform] = useState<Platform | "">("");
  const [pageFilter, setPageFilter] = useState<"all" | "gap" | "client">("all");
  const [pageSearch, setPageSearch] = useState("");
  const [pageLimit, setPageLimit] = useState(25);

  const pm = useMemo(() => new Map(run.prompts.map((p) => [p.id, p])), [run.prompts]);
  const rs = useMemo(() => all.filter((r) => inSlice(r, pm, { platform: platform || undefined })), [all, pm, platform]);
  const channels = useMemo(() => channelStats(rs), [rs]);
  const stats = useMemo(() => sourceStats(rs), [rs]);
  const hm = useMemo(() => heatmap(all, run.prompts, platform || undefined), [all, run.prompts, platform]);
  const cols = SOURCE_TYPES.filter((t) => hm.some((row) => row.cells[t] > 0));
  const domains = useMemo(() => topDomains(rs, 12), [rs]);
  const client = run.setup.brands.find((b) => b.role === "client")!;
  const brandDomains = Object.fromEntries(run.setup.brands.map((b) => [b.name, b.domain]));
  const brands = useMemo(() => brandRates(rs, run.setup.brands.map((b) => b.name), client.domain, brandDomains), [rs, run.setup.brands, client.domain]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = useMemo(() => citedPages(rs, run.prompts, run.setup.brands), [rs, run.prompts, run.setup.brands]);
  const shownPages = pages
    .filter((p) => (pageFilter === "gap" ? p.gap : pageFilter === "client" ? p.featuresClient === true : true))
    .filter((p) => !pageSearch || (p.url + " " + p.title).toLowerCase().includes(pageSearch.toLowerCase()));
  const scorecard = useMemo(() => brandMetrics(rs, run.setup.brands, run.prompts), [rs, run.setup.brands, run.prompts]);
  const untracked = useMemo(() => untrackedBrands(rs, run.setup.brands), [rs, run.setup.brands]);
  const [trackedNow, setTrackedNow] = useState<string[]>([]);
  /** Add a discovered name to the project as a competitor; it is scored from the next check. */
  async function track(name: string) {
    const res = await fetch(`/api/projects/${run.projectId}`, { cache: "no-store" });
    if (!res.ok) return;
    const project = await res.json();
    if (!project.brands.some((b: { name: string }) => b.name.toLowerCase() === name.toLowerCase())) {
      const saved = await fetch(`/api/projects/${run.projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ brands: [...project.brands, { name, domain: "", aliases: [], role: "competitor" }] }) });
      if (!saved.ok) return;
    }
    setTrackedNow((t) => [...t, name]);
  }
  const ans = answered(rs);
  const insights = useMemo(() => {
    const out: string[] = [];
    if (!ans.length) return out;
    const meRate = brands.find((b) => b.isClient);
    const rivals = brands.filter((b) => !b.isClient).sort((a, b) => b.mentionRate - a.mentionRate);
    const lead = rivals[0];
    out.push(
      meRate && meRate.mentions
        ? `${client.name} is named in ${pct(meRate.mentionRate)} of answers (${meRate.mentions} of ${ans.length}).`
        : `${client.name} is not named in any of the ${ans.length} AI answers yet.`,
    );
    if (lead && lead.mentions) out.push(`${lead.name} leads the competitors, named in ${pct(lead.mentionRate)} of answers.`);
    const top = channels.filter((c) => c.citations).sort((a, b) => b.citations - a.citations);
    if (top.length) out.push(`AI's sources come mostly from ${top.slice(0, 3).map((c) => `${c.channel.toLowerCase()} (${pct(c.share)})`).join(", ")}.`);
    const social = channels.filter((c) => ["Instagram", "YouTube", "Reddit", "Pinterest", "Quora", "Facebook"].includes(c.channel) && c.citations);
    if (social.length) out.push(`Social and video show up too: ${social.map((c) => `${c.channel} ${c.citations}`).join(", ")} citations.`);
    if (domains[0]) out.push(`Most cited website: ${domains[0].domain} (${domains[0].count} citations).`);
    const gap = pages.find((p) => p.gap);
    if (gap) out.push(`First page to get onto: ${gap.title.length > 70 ? gap.domain : gap.title} (${gap.domain}), which features ${gap.competitors.join(", ")} but not ${client.name}.`);
    if (untracked[0]) out.push(`${untracked[0].name} is named in ${untracked[0].answers} answers but isn't tracked: consider adding it as a competitor.`);
    return out;
  }, [ans.length, brands, channels, domains, pages, untracked, client.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const noAio = all.filter((r) => !r.aioPresent).length;
  const me = brands.find((b) => b.isClient)!;

  if (run.status !== "complete") return <p className="text-sm text-slate-600">Results appear when collection is complete.</p>;

  const shareData = stats.stats
    .filter((s) => s.citations > 0)
    .sort((a, b) => b.share - a.share)
    .map((s) => ({ type: s.type.replace(" / Publisher", "").replace(" / Forum", ""), "Citation Share": +(s.share * 100).toFixed(1), "Presence Rate": +(s.presence * 100).toFixed(1) }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Source analysis</h2>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Platform
          <select id="platform-filter" className={inputCls + " w-56"} value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "")}>
            <option value="">All platforms</option>
            {run.setup.platforms.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="AI answers analysed" value={ans.length} hint={noAio ? `${noAio} prompts showed no AI Overview` : undefined} />
        <Stat label="Citations" value={stats.totalCitations} hint={`${domains.length ? new Set(ans.flatMap((r) => r.citations.map((c) => c.domain))).size : 0} unique websites`} />
        <Stat label={`${client.name} mention rate`} value={pct(me.mentionRate)} hint={`${me.mentions} of ${ans.length} answers name the client`} />
        <Stat label={`${client.name} citation rate`} value={pct(me.citationRate)} hint={`${me.cites} answers cite ${client.domain}`} />
      </div>

      {ans.length > 0 && stats.totalCitations === 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Why 0 citations:</strong>{" "}
          {(() => {
            const shown = [...new Set(ans.map((r) => r.platform))];
            const noWeb = shown.filter((pl) => !PLATFORM_INFO[pl]?.web);
            const pasted = shown.filter((pl) => PLATFORM_INFO[pl]?.web);
            return [
              noWeb.length ? `${noWeb.join(" and ")} answer${noWeb.length === 1 ? "s" : ""} from the model without web search, so ${noWeb.length === 1 ? "it gives" : "they give"} no sources.` : "",
              pasted.length ? `${pasted.join(" and ")} answers were saved without their links: copy each answer with the platform's copy button, or use Bulk capture.` : "",
              "Sources come from Google AI Overview and from ChatGPT or Perplexity answers pasted with their links.",
            ]
              .filter(Boolean)
              .join(" ");
          })()}
        </p>
      )}

      <Card>
        <CardHeader title="Key insights" subtitle="What this check found, in plain words." />
        <ul className="space-y-2.5 px-5 py-4 text-sm text-slate-800">
          {insights.map((t, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-indigo-50 text-[11px] font-semibold text-indigo-700">{i + 1}</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Citations by channel" subtitle="Where the AI's sources sit: Instagram, YouTube, Reddit, AI listicles, marketplaces and more." />
        <div className="overflow-x-auto p-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3 text-right">Citations</th>
                <th className="py-2 pr-3 text-right">Share</th>
                <th className="py-2 pr-3 text-right">Answers</th>
                <th className="py-2 pr-3 text-right">Your brand on page</th>
                <th className="py-2 pr-3">Platforms</th>
                <th className="py-2">Example links</th>
              </tr>
            </thead>
            <tbody>
              {channels.filter((c) => c.citations > 0).map((c) => (
                <tr key={c.channel} className={cx("border-t border-slate-100 align-top", c.citations ? "" : "text-slate-400")}>
                  <td className="py-2 pr-3">
                    <div className="font-medium">{c.channel}</div>
                    <div className="text-xs text-slate-500">{CHANNEL_HINT[c.channel]}</div>
                  </td>
                  <td className="tabular py-2 pr-3 text-right">{c.citations}</td>
                  <td className="tabular py-2 pr-3 text-right">{c.citations ? pct(c.share) : "–"}</td>
                  <td className="tabular py-2 pr-3 text-right">{c.answers}</td>
                  <td className="tabular py-2 pr-3 text-right">{c.citations ? c.clientOnPage : "–"}</td>
                  <td className="py-2 pr-3 text-xs">{c.platforms.join(", ") || "–"}</td>
                  <td className="py-2 text-xs">
                    {c.examples.length
                      ? c.examples.map((e) => (
                          <a key={e.url} href={e.url} target="_blank" rel="noreferrer" className="block max-w-xs truncate text-indigo-600 hover:underline" title={e.url}>
                            {e.title}
                          </a>
                        ))
                      : "Not cited in this check"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {channels.some((c) => !c.citations) && (
            <p className="pt-3 text-xs text-slate-500">Not cited in this check: {channels.filter((c) => !c.citations).map((c) => c.channel).join(", ")}.</p>
          )}
        </div>
      </Card>

      <details className="group rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer list-none px-5 py-3 text-sm font-medium text-indigo-700 hover:bg-slate-50">
          <span className="group-open:hidden">Show detailed analysis</span>
          <span className="hidden group-open:inline">Hide detailed analysis</span>
          <span className="ml-2 text-xs font-normal text-slate-500">by intent, brand scorecard, every cited page</span>
        </summary>
        <div className="space-y-6 border-t border-slate-100 p-4">
      <Card>
        <CardHeader title="Where AI's citations go, by intent" subtitle="Citation Share per row (sums to 100%). n = citations in that row." />
        <div className="overflow-x-auto p-5">
          <table className="w-full border-separate border-spacing-1 text-sm">
            <thead>
              <tr>
                <th className="w-36 text-left text-xs font-medium text-slate-500">Intent</th>
                {cols.map((c) => (
                  <th key={c} className="min-w-20 text-center text-xs font-medium text-slate-500">
                    {c}
                  </th>
                ))}
                <th className="text-right text-xs font-medium text-slate-500">n</th>
              </tr>
            </thead>
            <tbody>
              {hm.map((row) => {
                const max = Math.max(...cols.map((c) => row.cells[c]));
                return (
                  <tr key={row.intent}>
                    <td className="pr-2 text-sm font-medium text-slate-800">{row.intent}</td>
                    {cols.map((c) => {
                      const v = row.cells[c];
                      return (
                        <td
                          key={c}
                          className={cx("tabular rounded-md px-2 py-2.5 text-center text-xs", v === max && v > 0 ? "font-semibold" : "")}
                          style={{ background: `rgba(79,70,229,${0.06 + v * 1.4})`, color: v > 0.32 ? "white" : "#0f172a" }}
                          title={`${row.intent} · ${c}: ${pct(v, 1)}`}
                        >
                          {v > 0 ? pct(v) : "–"}
                        </td>
                      );
                    })}
                    <td className="tabular text-right text-xs text-slate-500">{row.totalCitations}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Citation Share vs Presence Rate" subtitle="Share sums to 100%; presence = % of answers citing that type at least once." />
          <div className="h-80 p-4">
            <ResponsiveContainer>
              <BarChart data={shareData} layout="vertical" margin={{ left: 20, right: 16 }}>
                <CartesianGrid horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" unit="%" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="type" width={110} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Citation Share" fill="#4f46e5" radius={[0, 4, 4, 0]} />
                <Bar dataKey="Presence Rate" fill="#a5b4fc" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Client vs competitors" subtitle="Mention = named in the answer · Citation = their website is a source." />
          <div className="h-80 p-4">
            <ResponsiveContainer>
              <BarChart data={brands.map((b) => ({ name: b.name, Mention: +(b.mentionRate * 100).toFixed(1), Citation: +(b.citationRate * 100).toFixed(1) }))} margin={{ right: 8 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis unit="%" tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Mention" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Citation" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Brand scorecard"
          subtitle="How each answer treats each brand. Ranges are 95% intervals: when two ranges overlap, the difference may be noise. Grey = too few answers to rely on."
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Brand</th>
                <th className="px-5 py-2 font-medium">Visibility</th>
                <th className="px-5 py-2 font-medium">Avg position</th>
                <th className="px-5 py-2 font-medium">Share of voice</th>
                <th className="px-5 py-2 font-medium">Recommended when named</th>
                <th className="px-5 py-2 font-medium">Net sentiment</th>
                <th className="px-5 py-2 font-medium">Consistency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scorecard.map((b) => (
                <tr key={b.name} className={b.isClient ? "bg-indigo-50/50" : undefined}>
                  <td className="px-5 py-2.5 font-medium">{b.name}{b.isClient && <span className="ml-2 text-xs text-indigo-600">client</span>}</td>
                  <td className="px-5 py-2.5"><RateCell r={b.visibility} /></td>
                  <td className="tabular px-5 py-2.5">{b.avgPosition ? <>{b.avgPosition.value.toFixed(1)} <span className="text-xs text-slate-400">n={b.avgPosition.n}</span></> : "—"}</td>
                  <td className="tabular px-5 py-2.5">{pct(b.shareOfVoice)}</td>
                  <td className="px-5 py-2.5">{b.mentions ? <RateCell r={b.recommendationRate} /> : "—"}</td>
                  <td className="tabular px-5 py-2.5">
                    {b.netSentiment ? <>{b.netSentiment.value > 0 ? "+" : ""}{b.netSentiment.value} <span className="text-xs text-slate-400">({b.netSentiment.low} to {b.netSentiment.high})</span></> : "—"}
                  </td>
                  <td className="px-5 py-2.5">{b.consistency ? <RateCell r={b.consistency} /> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {untracked.length > 0 && (
        <Card>
          <CardHeader
            title="Brands the AI names that you don't track"
            subtitle="Names the answers list side by side with your tracked brands. Likely rivals you have not set up; may include a product line now and then."
          />
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Name</th>
                <th className="px-5 py-2 font-medium">Answers naming it</th>
                <th className="px-5 py-2 font-medium">Listed with</th>
                <th className="px-5 py-2 font-medium">Example</th>
                {run.projectId && <th className="px-5 py-2 font-medium" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {untracked.map((b) => (
                <tr key={b.name}>
                  <td className="px-5 py-2.5 font-medium">{b.name}</td>
                  <td className="tabular px-5 py-2.5">
                    {b.answers} <span className="text-xs text-slate-400">({pct(b.visibility.value)})</span>
                  </td>
                  <td className="px-5 py-2.5 text-slate-600">{b.listedWith.join(", ")}</td>
                  <td className="max-w-md px-5 py-2.5 text-xs text-slate-500">{b.example}</td>
                  {run.projectId && (
                    <td className="px-5 py-2.5 text-right">
                      {trackedNow.includes(b.name) ? (
                        <span className="text-xs text-emerald-700">Tracked from next check</span>
                      ) : (
                        <button type="button" className="text-xs font-medium text-indigo-700 hover:underline" onClick={() => track(b.name)}>
                          Track as competitor
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Cited pages"
          subtitle={`${pages.length} pages cited; ${pages.filter((p) => p.featuresClient !== null).length} opened and read for brand names (some sites refuse automated readers). "Competitor, not you" = cited pages that feature a competitor but not the client: the pages to get onto first.`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Search pages" className={inputCls + " w-48"} placeholder="Search URL or title" value={pageSearch} onChange={(e) => setPageSearch(e.target.value)} />
              <select aria-label="Filter pages" className={inputCls + " w-48"} value={pageFilter} onChange={(e) => setPageFilter(e.target.value as typeof pageFilter)}>
                <option value="all">All pages</option>
                <option value="gap">Competitor, not you ({pages.filter((p) => p.gap).length})</option>
                <option value="client">Features the client</option>
              </select>
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Page</th>
                <th className="px-5 py-2 font-medium">Type</th>
                <th className="px-5 py-2 text-right font-medium">Answers</th>
                <th className="px-5 py-2 text-right font-medium">Avg position</th>
                <th className="px-5 py-2 font-medium">Platforms</th>
                <th className="px-5 py-2 font-medium">Client on page</th>
                <th className="px-5 py-2 font-medium">Competitors on page</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shownPages.slice(0, pageLimit).map((p) => (
                <tr key={p.url} className={p.gap ? "bg-amber-50/60" : undefined}>
                  <td className="max-w-md px-5 py-2.5">
                    <a href={`https://${p.url}`} target="_blank" rel="noopener noreferrer nofollow" className="block truncate font-medium text-indigo-700 hover:underline" title={p.url}>
                      {p.title}
                    </a>
                    <span className="block truncate text-xs text-slate-400">{p.url}</span>
                  </td>
                  <td className="px-5 py-2.5 text-slate-600">{p.sourceType}</td>
                  <td className="tabular px-5 py-2.5 text-right">
                    {p.answers} <span className="text-xs text-slate-400">({pct(p.share)})</span>
                  </td>
                  <td className="tabular px-5 py-2.5 text-right">{p.avgPosition}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-600">{p.platforms.join(", ")}</td>
                  <td className="px-5 py-2.5">{p.featuresClient === null ? <span className="text-slate-400">could not be read</span> : p.featuresClient ? "Yes" : "No"}</td>
                  <td className="px-5 py-2.5 text-xs">{p.competitors.join(", ") || "—"}</td>
                </tr>
              ))}
              {!shownPages.length && (
                <tr>
                  <td colSpan={7} className="px-5 py-6 text-center text-slate-500">No pages match.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {shownPages.length > pageLimit && (
          <div className="border-t border-slate-100 px-5 py-3">
            <button className="text-sm font-medium text-indigo-700" onClick={() => setPageLimit((n) => n + 50)}>
              Show more ({shownPages.length - pageLimit} left)
            </button>
          </div>
        )}
      </Card>
      </div>
      </details>

      <Card>
        <CardHeader title="Top cited websites" subtitle="The exact domains to target." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">#</th>
                <th className="px-5 py-2 font-medium">Domain</th>
                <th className="px-5 py-2 font-medium">Source type</th>
                <th className="px-5 py-2 text-right font-medium">Citations</th>
                <th className="px-5 py-2 font-medium">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {domains.map((d, i) => (
                <tr key={d.domain}>
                  <td className="tabular px-5 py-2.5 text-slate-400">{i + 1}</td>
                  <td className="px-5 py-2.5 font-medium">{d.domain}</td>
                  <td className="px-5 py-2.5 text-slate-600">{d.type}</td>
                  <td className="tabular px-5 py-2.5 text-right">{d.count}</td>
                  <td className="px-5 py-2.5">
                    <div className="h-1.5 w-40 rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(d.count / domains[0].count) * 100}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function RateCell({ r }: { r: Rate }) {
  const ok = reliable(r);
  return (
    <span className={cx("tabular", !ok && "text-slate-400")} title={`${r.n} answers`}>
      {pct(r.value)} <span className="text-xs text-slate-400">({pct(r.low)}–{pct(r.high)})</span>
    </span>
  );
}
