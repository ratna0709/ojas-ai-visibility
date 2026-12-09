"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { Save } from "lucide-react";
import { Badge, Button, Card, CardHeader, Stat, cx, pct } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { usePlan } from "@/client/use-plan";
import { PRESETS, RAMP, presetActions, project, projectionBase } from "@/domain/plan/projection";
import { SCENARIOS, type ScenarioName } from "@/domain/plan/types";
import type { SourceType } from "@/domain/types";

export default function ProjectionPage() {
  const { id } = useParams<{ id: string }>();
  const run = useStore().getRun(id)!;
  const rs = useResponses(run);
  const { view, plan, save, error } = usePlan(id);
  const base = useMemo(() => projectionBase(rs, run.prompts, run.setup.brands), [rs, run.prompts, run.setup.brands]);
  const client = run.setup.brands.find((b) => b.role === "client");

  const [scenario, setScenario] = useState<ScenarioName>("Expected");
  const [actions, setActions] = useState<Partial<Record<SourceType, number>>>({});
  const [conversion, setConversion] = useState(PRESETS.Expected.conversion);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);

  // Start from the saved projection when there is one, otherwise from "Expected".
  useEffect(() => {
    if (loaded || !plan || !base.answers) return;
    const p = plan.projection;
    setScenario(p?.scenario ?? "Expected");
    setActions(p?.actions ?? presetActions(base, PRESETS.Expected.pages));
    setConversion(p?.conversion ?? PRESETS.Expected.conversion);
    setLoaded(true);
  }, [plan, base, loaded]);

  const pick = (s: ScenarioName) => {
    setScenario(s);
    setSaved(false);
    if (s !== "Custom") {
      setActions(presetActions(base, PRESETS[s].pages));
      setConversion(PRESETS[s].conversion);
    }
  };
  const p = useMemo(() => project(base, actions, conversion), [base, actions, conversion]);

  if (run.status !== "complete") return <p className="text-sm text-slate-600">The projection appears when collection is complete.</p>;

  const sp = plan?.projection;
  const actual = (view?.actual ?? []).map((a) => ({ month: sp ? Math.max(0, (Date.parse(a.at) - Date.parse(sp.savedAt)) / (30 * 86_400_000)) : 0, actual: a.rate.value, checkNo: a.checkNo })).filter((a) => a.month <= 6);
  const data = [...p.path.map((x) => ({ month: x.month, expected: x.expected, band: [x.low, x.high] as [number, number] })), ...actual].sort((a, b) => a.month - b.month);
  const top = Math.min(1, Math.max(p.high, ...actual.map((a) => a.actual), 0.1) * 1.15);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Projection</h2>
        <p className="text-sm text-slate-600">
          An estimate of where {client?.name ?? "the client"}&apos;s mention rate could go if the plan is carried out. The starting point and the pages are measured; the rate at which answers change is an assumption you can move. It is a
          target to test against later checks, not a promise.
        </p>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      {base.levers.length === 0 ? (
        <Card className="px-5 py-4 text-sm text-slate-600">
          This run has no target page to project from: no cited page names a competitor without {client?.name ?? "the client"} in an answer that leaves {client?.name ?? "the client"} out.
          {base.unsourced > 0 && ` ${base.unsourced} of ${base.answers} answers cite no source at all.`}
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {SCENARIOS.map((s) => (
              <button
                key={s}
                onClick={() => pick(s)}
                className={cx("rounded-full border px-3 py-1.5 text-sm", s === scenario ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
              >
                {s}
              </button>
            ))}
            <span className="text-xs text-slate-500">{scenario === "Custom" ? "Set the sliders yourself." : PRESETS[scenario].note}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <Stat label="Mention rate today" value={pct(p.baseline)} hint={`${base.named} of ${base.answers} answers (measured)`} />
            <Stat label="Projected at 6 months" value={pct(p.projected)} hint={`range ${pct(p.low)} to ${pct(p.high)} (assumed)`} />
            <Stat label="Assumed lift" value={`+${(p.lift * 100).toFixed(1)} pts`} hint={`${pct(conversion)} of ${p.reachable} reachable answers`} />
            <Stat label="Reachable answers" value={p.reachable} hint="cite a chosen page, do not name the client (measured)" />
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader title="Actions" subtitle="Target pages to get onto, per website type. Most-cited pages first." />
              <div className="space-y-4 px-5 py-4 text-sm">
                {base.levers.map((l) => {
                  const n = actions[l.type] ?? 0;
                  const row = p.byType.find((b) => b.type === l.type);
                  return (
                    <div key={l.type}>
                      <div className="flex items-center justify-between">
                        <label htmlFor={`a-${l.type}`} className="font-medium text-slate-800">
                          {l.type}
                        </label>
                        <span className="tabular text-xs text-slate-600">
                          {n} of {l.pages.length} pages · +{row?.adds ?? 0} answers
                        </span>
                      </div>
                      <input
                        id={`a-${l.type}`}
                        type="range"
                        min={0}
                        max={l.pages.length}
                        value={n}
                        className="mt-1 w-full accent-indigo-600"
                        onChange={(e) => {
                          setScenario("Custom");
                          setSaved(false);
                          setActions({ ...actions, [l.type]: Number(e.target.value) });
                        }}
                      />
                    </div>
                  );
                })}
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <label htmlFor="conv" className="font-medium text-slate-800">
                      Assumed conversion
                    </label>
                    <span className="tabular text-xs text-slate-600">{pct(conversion)}</span>
                  </div>
                  <input
                    id="conv"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(conversion * 100)}
                    className="mt-1 w-full accent-indigo-600"
                    onChange={(e) => {
                      setScenario("Custom");
                      setSaved(false);
                      setConversion(Number(e.target.value) / 100);
                    }}
                  />
                  <p className="mt-1 text-xs text-slate-500">Of the answers that cite a page, the share that start naming the client once it is on that page. Nobody knows this number in advance.</p>
                </div>
              </div>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader title="6-month path" subtitle="Line: assumed path. Shaded: half to one and a half times the assumed conversion. Dots: what later checks measured." />
              <div className="h-72 px-3 py-4">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" type="number" domain={[0, 6]} ticks={[0, 1, 2, 3, 4, 5, 6]} tickFormatter={(m) => (m === 0 ? "Now" : `M${m}`)} tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, top]} tickFormatter={(v) => pct(v)} tick={{ fontSize: 12 }} width={44} />
                    <Tooltip formatter={(v, name) => (Array.isArray(v) ? [`${pct(v[0] as number)} to ${pct(v[1] as number)}`, "Range"] : [pct(v as number), name === "actual" ? "Measured" : "Assumed path"])} labelFormatter={(m) => (m === 0 ? "Now" : `Month ${(+m).toFixed(1).replace(/\.0$/, "")}`)} />
                    <Area dataKey="band" stroke="none" fill="#6366f1" fillOpacity={0.15} connectNulls isAnimationActive={false} />
                    <Line dataKey="expected" stroke="#4f46e5" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                    <Scatter dataKey="actual" fill="#059669" isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="How the number is built" />
            <div className="space-y-2 px-5 py-4 text-sm text-slate-700">
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  <Badge tone="green">Measured</Badge> {client?.name} is named in {base.named} of {base.answers} answers: {pct(p.baseline)}.
                </li>
                <li>
                  <Badge tone="green">Measured</Badge> The chosen pages are cited by {p.reachable} answers that do not name {client?.name}
                  {p.byType.filter((b) => b.pages > 0).length > 0 && ` (${p.byType.filter((b) => b.pages > 0).map((b) => `${b.type}: ${b.pages} page${b.pages === 1 ? "" : "s"}, +${b.adds}`).join("; ")})`}. An answer citing two chosen
                  pages is counted once.
                </li>
                <li>
                  <Badge tone="amber">Assumed</Badge> {pct(conversion)} of those answers start naming {client?.name}: {p.reachable} × {pct(conversion)} ÷ {base.answers} = +{(p.lift * 100).toFixed(1)} points.
                </li>
                <li>
                  <Badge tone="amber">Assumed</Badge> The effect arrives gradually: {RAMP.slice(1, 4).map((f, i) => `${pct(f)} by month ${i + 1}`).join(", ")}, all of it by month 6.
                </li>
              </ol>
              <p className="text-xs text-slate-500">
                Limits: {base.unsourced > 0 ? `${base.unsourced} of ${base.answers} answers cite no source, so this model cannot move them. ` : ""}
                {base.answers < 100 ? `With ${base.answers} answers, the starting rate itself is uncertain by several points. ` : ""}
                Getting onto a cited page does not guarantee the AI will name the brand, and AI answers change on their own between checks.
              </p>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={!plan}
              onClick={async () => {
                const ok = await save({ ...plan!, projection: { scenario, actions, conversion, baseline: p.baseline, projected: p.projected, savedAt: new Date().toISOString() } });
                setSaved(ok);
              }}
            >
              <Save className="h-4 w-4" /> Save as our target
            </Button>
            <span className="text-xs text-slate-500">
              {saved
                ? "Saved. The Tracker now compares later checks with this target."
                : sp
                  ? `Current target: ${pct(sp.projected)} (${sp.scenario}), saved ${new Date(sp.savedAt).toLocaleDateString()}. Saving again replaces it and restarts the 6 months.`
                  : "Saving fixes this projection so later checks can be compared with it."}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
