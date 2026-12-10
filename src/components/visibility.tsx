"use client";

import { ArrowDownRight, ArrowUpRight, CheckCircle2, Minus } from "lucide-react";
import { Badge, Card, CardHeader, cx } from "@/components/ui";
import type { Dashboard } from "@/domain/analytics/dashboard";
import { clearlyDifferent, type Rate } from "@/domain/analytics/stats";

const pc = (x: number) => Math.round(x * 100);
const range = (r: Rate) => (r.n ? `${pc(r.low)}–${pc(r.high)}% · ${r.n} answers` : "no answers yet");

/** Semicircle gauge for a 0-100 score. Grey band = the 95% range. */
export function Gauge({ score, rate, size = 160 }: { score: number | null; rate?: Rate | null; size?: number }) {
  const r = size / 2 - 12;
  const cx0 = size / 2;
  const cy0 = size / 2 + 4;
  const arc = (from: number, to: number) => {
    const a = Math.PI * (1 - from);
    const b = Math.PI * (1 - to);
    const p = (t: number) => `${cx0 + r * Math.cos(t)} ${cy0 - r * Math.sin(t)}`;
    return `M ${p(a)} A ${r} ${r} 0 0 1 ${p(b)}`;
  };
  const v = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const tone = score == null ? "#cbd5e1" : score >= 50 ? "#059669" : score >= 25 ? "#d97706" : "#e11d48";
  return (
    <svg width={size} height={size / 2 + 16} viewBox={`0 0 ${size} ${size / 2 + 16}`} role="img" aria-label={score == null ? "No score yet" : `Visibility score ${score} of 100`}>
      <path d={arc(0, 1)} stroke="#e2e8f0" strokeWidth={12} fill="none" strokeLinecap="round" />
      {rate && rate.n > 0 && rate.high > rate.low && <path d={arc(rate.low, rate.high)} stroke="#94a3b8" strokeOpacity={0.45} strokeWidth={12} fill="none" />}
      {v > 0 && <path d={arc(0, Math.max(v, 0.005))} stroke={tone} strokeWidth={6} fill="none" strokeLinecap="round" />}
      <text x={cx0} y={cy0 - 6} textAnchor="middle" className="fill-slate-900" style={{ fontSize: size / 5, fontWeight: 600 }}>
        {score == null ? "–" : score}
      </text>
      <text x={cx0} y={cy0 + 10} textAnchor="middle" className="fill-slate-500" style={{ fontSize: 11 }}>
        of 100
      </text>
    </svg>
  );
}

/**
 * Change in points since the previous check. `real` = the two 95% ranges do not overlap;
 * otherwise the change is shown grey as within noise, so a small sample is not read as a trend.
 */
export function Delta({ value, real = true }: { value: number | null; real?: boolean }) {
  if (value == null) return <span className="text-xs text-slate-400">no previous check</span>;
  if (!real)
    return (
      <span className="text-xs text-slate-500" title="The 95% ranges of the two checks overlap: this change may be noise.">
        {value > 0 ? "+" : ""}
        {value} pts · within noise
      </span>
    );
  const Icon = value >= 1 ? ArrowUpRight : value <= -1 ? ArrowDownRight : Minus;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-xs font-medium", value >= 1 ? "text-emerald-700" : value <= -1 ? "text-rose-700" : "text-slate-500")}>
      <Icon className="h-3.5 w-3.5" />
      {value > 0 ? "+" : ""}
      {value} pts
    </span>
  );
}

/** Horizontal bar with the 95% range as a faint band. */
export function RateBar({ rate, tone = "bg-indigo-600" }: { rate: Rate; tone?: string }) {
  return (
    <div className="relative h-2 w-full rounded-full bg-slate-100" title={range(rate)}>
      {rate.n > 0 && <div className="absolute inset-y-0 rounded-full bg-slate-300/60" style={{ left: `${pc(rate.low)}%`, width: `${Math.max(0, pc(rate.high) - pc(rate.low))}%` }} />}
      <div className={cx("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: `${pc(rate.value)}%` }} />
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-slate-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

const INTENT_TONE: Record<string, string> = {
  Informational: "bg-sky-500",
  Comparative: "bg-violet-500",
  Instructional: "bg-teal-500",
  Commercial: "bg-amber-500",
  Transactional: "bg-emerald-600",
};

export interface DashboardData {
  check: { id: string; checkNo?: number; status: string; at: string } | null;
  dashboard: Dashboard | null;
  previous: { checkNo?: number; score: number; visibility: Rate; mentions: number; citations: number } | null;
}

/** The whole dashboard block for a project's latest check. */
export function VisibilityDashboard({ data, clientName }: { data: DashboardData; clientName: string }) {
  const d = data.dashboard;
  if (!d || !data.check) return <Card className="p-6 text-sm text-slate-600">No check yet. Run the first check to see the dashboard.</Card>;
  const change = data.previous && d.answers ? d.score - data.previous.score : null;
  const real = !!data.previous && clearlyDifferent(d.visibility, data.previous.visibility);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="AI visibility"
          subtitle={`Check #${data.check.checkNo ?? "?"} · ${new Date(data.check.at).toLocaleDateString()}${data.check.status === "collecting" ? " · still collecting" : ""}. Score = share of answers that name ${clientName}.`}
        />
        <div className="grid gap-4 p-5 md:grid-cols-[200px_1fr]">
          <div className="flex flex-col items-center justify-center">
            <Gauge score={d.answers ? d.score : null} rate={d.visibility} />
            <Delta value={change} real={real} />
            <p className="mt-1 text-center text-xs text-slate-500">95% range {range(d.visibility)}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Mentions" value={d.mentions} hint={`answers naming ${clientName}`} />
            <Kpi label="Citations" value={d.citations} hint="times your site is a source" />
            <Kpi label="Cited pages" value={d.citedPages.length} hint="distinct pages of your site" />
            <Kpi label="Answers analysed" value={d.answers} hint={`${d.totalCitations} sources cited overall`} />
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Distribution by AI platform" subtitle="Share of each platform's answers naming the client. Grey band = 95% range." />
          <ul className="space-y-3 p-5">
            {d.byPlatform.map((p) => (
              <li key={p.platform}>
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span className="font-medium">{p.platform}</span>
                  <span className="tabular text-slate-600">
                    {pc(p.visibility.value)}% <span className="text-xs text-slate-400">· {p.mentions}/{p.answers} · {p.citations} cites</span>
                  </span>
                </div>
                <RateBar rate={p.visibility} />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Visibility by intent" subtitle="Where in the buying journey the client shows up." />
          <ul className="space-y-3 p-5">
            {d.byIntent.map((x) => (
              <li key={x.intent}>
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span className="font-medium">{x.intent}</span>
                  <span className="tabular text-slate-600">
                    {pc(x.visibility.value)}% <span className="text-xs text-slate-400">· {x.answers} answers</span>
                  </span>
                </div>
                <RateBar rate={x.visibility} tone={INTENT_TONE[x.intent]} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Brands compared" subtitle="Visibility and share of voice in the same answers." />
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Brand</th>
                <th className="px-2 py-2 text-right font-medium">Visibility</th>
                <th className="px-2 py-2 text-right font-medium">Share of voice</th>
                <th className="px-5 py-2 text-right font-medium">Mentions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.brands.map((b) => (
                <tr key={b.name} className={b.isClient ? "bg-indigo-50/50" : undefined}>
                  <td className="px-5 py-2 font-medium">
                    {b.name} {b.isClient && <Badge tone="indigo">client</Badge>}
                  </td>
                  <td className="tabular px-2 py-2 text-right" title={range(b.visibility)}>{pc(b.visibility.value)}%</td>
                  <td className="tabular px-2 py-2 text-right">{pc(b.shareOfVoice)}%</td>
                  <td className="tabular px-5 py-2 text-right">{b.mentions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card>
          <CardHeader title="Your cited pages" subtitle="Pages of the client's site the answers use as sources." />
          {d.citedPages.length ? (
            <ul className="divide-y divide-slate-100">
              {d.citedPages.slice(0, 10).map((p) => (
                <li key={p.url} className="flex items-center gap-3 px-5 py-2 text-sm">
                  <a className="min-w-0 flex-1 truncate text-indigo-700 hover:underline" href={p.url} target="_blank" rel="noreferrer">
                    {p.url.replace(/^https?:\/\//, "")}
                  </a>
                  <span className="tabular text-slate-600">{p.count}×</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 text-sm text-slate-500">No page of the client&apos;s site was cited in this check.</p>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Prompts" subtitle="Each prompt's share of answers naming the client, which platforms named it, and who was named most." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Prompt</th>
                <th className="px-2 py-2 font-medium">Intent</th>
                <th className="w-40 px-2 py-2 font-medium">Visibility</th>
                <th className="px-2 py-2 font-medium">Named on</th>
                <th className="px-2 py-2 font-medium">Top brands</th>
                <th className="px-5 py-2 font-medium">Cited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.prompts.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="px-5 py-2.5">
                    <div className="text-slate-800">{p.text}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {[p.patternId, p.bucket, p.stage].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className={cx("h-2 w-2 rounded-full", INTENT_TONE[p.intent])} /> {p.intent}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="tabular mb-1 text-xs text-slate-600">
                      {p.answers ? `${pc(p.visibility.value)}% · ${p.answers}` : "—"}
                    </div>
                    {p.answers > 0 && <RateBar rate={p.visibility} tone={INTENT_TONE[p.intent]} />}
                  </td>
                  <td className="px-2 py-2.5 text-xs text-slate-600">{p.platforms.join(", ") || "—"}</td>
                  <td className="px-2 py-2.5 text-xs text-slate-600">{p.topBrands.join(", ") || "—"}</td>
                  <td className="px-5 py-2.5">{p.clientCited ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Client site cited" /> : <span className="text-xs text-slate-400">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
