"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, Lock, Shuffle, XCircle } from "lucide-react";
import { useStore } from "@/client/store";
import { Badge, Button, Card, CardHeader, cx, inputCls } from "@/components/ui";
import { PALETTE_COLUMNS, PATTERN_GUIDE, checkRows, ecoInput, ecoStatus, qaPass, type EcoPrompt, type EcoQa, type Palette, type PaletteKey } from "@/domain/prompts/ecosystem";
import { INTENTS, type Run } from "@/domain/types";

const QA_COLS: { key: keyof EcoQa; label: string }[] = [
  { key: "brandFree", label: "Brand-free" },
  { key: "competitorRule", label: "Competitor rule" },
  { key: "unique", label: "Unique" },
  { key: "keywordPresent", label: "Keyword" },
  { key: "form", label: "Question form" },
];

/** Prompt Output for one-keyword runs: 25 prompts with tags, QA checks, sheet status and the editable palette. */
export function EcoPrompts({ run }: { run: Run }) {
  const router = useRouter();
  const { updateRun, regeneratePrompts } = useStore();
  const locked = run.status !== "draft";
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const palette = run.palette;
  const [draft, setDraft] = useState<Record<PaletteKey, string>>(() => toDraft(palette));
  const [verb, setVerb] = useState(palette?.verb ?? "use");

  // QA runs again on every edit, so the columns always describe the text shown.
  const rows = useMemo(() => {
    const input = ecoInput(run.setup);
    const edited = run.prompts.map((p) => ({ ...p, text: edits[p.id] ?? p.text }));
    return checkRows(edited, input, palette) as EcoPrompt[];
  }, [run.prompts, run.setup, edits, palette]);
  const status = useMemo(() => (palette ? ecoStatus(rows, palette) : null), [rows, palette]);

  async function approve() {
    setBusy(true);
    try {
      await updateRun(run.id, { prompts: rows.map((p) => ({ ...p, text: p.text.trim() || run.prompts.find((q) => q.id === p.id)!.text })), status: "prompts-approved" });
      router.push(`/research/${run.id}/run`);
    } finally {
      setBusy(false);
    }
  }

  async function rebuild(withPalette: boolean) {
    setBusy(true);
    setEdits({});
    const next: Palette | undefined =
      withPalette && palette
        ? { ...palette, verb: verb.trim() || "use", source: "edited", values: Object.fromEntries(PALETTE_COLUMNS.map((c) => [c.key, draft[c.key].split(",").map((s) => s.trim()).filter(Boolean)])) as Palette["values"] }
        : undefined;
    await regeneratePrompts(run.id, "eco", next).finally(() => setBusy(false));
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {INTENTS.map((intent) => (
          <Card key={intent}>
            <CardHeader title={intent} action={<Badge tone="indigo">{rows.filter((p) => p.intent === intent).length} / 5</Badge>} />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Pattern</th>
                    <th className="px-2 py-2 font-medium">Prompt</th>
                    <th className="px-2 py-2 font-medium">Tags</th>
                    <th className="px-2 py-2 text-right font-medium">Words</th>
                    <th className="px-4 py-2 font-medium">QA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows
                    .filter((p) => p.intent === intent)
                    .map((p) => {
                      const pass = p.qa && qaPass(p.qa);
                      const failed = p.qa ? QA_COLS.filter((c) => !p.qa[c.key]).map((c) => c.label) : [];
                      const badWords = p.qa && (p.qa.words < 6 || p.qa.words > 22);
                      return (
                        <tr key={p.id} className="align-top">
                          <td className="w-40 px-4 py-2.5 align-top text-xs text-slate-500">
                            <div className="font-medium tabular">{p.patternId}</div>
                            <div className="mt-0.5 leading-snug text-slate-400">{PATTERN_GUIDE[p.patternId ?? ""]}</div>
                          </td>
                          <td className="w-full px-2 py-2">
                            {locked ? (
                              <span className="text-slate-800">{p.text}</span>
                            ) : (
                              <input aria-label={`Prompt ${p.patternId}`} className={inputCls} value={p.text} onChange={(e) => setEdits({ ...edits, [p.id]: e.target.value })} />
                            )}
                            {p.origin === "llm" ? (
                              <p className="mt-1 text-xs text-emerald-600">Written for this keyword by free AI · passed QA</p>
                            ) : (
                              p.build && <p className="mt-1 text-xs text-slate-400">Rule template: {p.build.filter(Boolean).join(" + ")}</p>
                            )}
                          </td>
                          <td className="px-2 py-2.5">
                            {p.tags && (
                              <div className="flex flex-wrap gap-1">
                                <Badge tone={p.tags.type === "Buying" ? "green" : "sky"}>{p.tags.type}</Badge>
                                <Badge>{p.tags.bucket}</Badge>
                                <Badge>{p.tags.stage}</Badge>
                              </div>
                            )}
                          </td>
                          <td className={cx("px-2 py-2.5 text-right tabular", badWords ? "text-rose-600 font-medium" : "text-slate-600")}>{p.qa?.words}</td>
                          <td className="px-4 py-2.5">
                            {pass ? (
                              <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                                <CheckCircle2 className="h-4 w-4" /> PASS
                              </span>
                            ) : (
                              <span className="inline-flex items-start gap-1 text-xs text-rose-700" title={failed.join(", ")}>
                                <XCircle className="h-4 w-4 shrink-0" /> {failed.length ? failed.join(", ") : "Word count"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>

      <div className="space-y-4 xl:sticky xl:top-8 xl:self-start">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Sheet status</span>
            {status && <Badge tone={status.ready ? "green" : "amber"}>{status.ready ? "READY" : "QA FAIL"}</Badge>}
          </div>
          {status && (
            <>
              <dl className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
                {INTENTS.map((i) => (
                  <div key={i} className="contents">
                    <dt className="text-slate-500">{i}</dt>
                    <dd className={cx("text-right tabular font-medium", status.perIntent[i] === 5 ? "text-slate-900" : "text-rose-600")}>{status.perIntent[i] ?? 0} / 5</dd>
                  </div>
                ))}
                {rows.some((r) => r.origin === "llm") ? (
                  <>
                    <dt className="text-slate-500">Written for keyword</dt>
                    <dd className="text-right tabular font-medium text-slate-900">{rows.filter((r) => r.origin === "llm").length} / 25</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-slate-500">Noun variants used</dt>
                    <dd className={cx("text-right tabular font-medium", status.variantsUsed >= 4 ? "text-slate-900" : "text-rose-600")}>{status.variantsUsed} (min 4)</dd>
                  </>
                )}
                <dt className="text-slate-500">Search volume</dt>
                <dd className="text-right font-medium text-slate-900">NEW</dd>
              </dl>
              {status.issues.length > 0 && (
                <ul className="mt-3 list-disc rounded-lg bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-900">
                  {status.issues.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
            </>
          )}
          {locked ? (
            <>
              <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                <Lock className="h-4 w-4" /> Approved and frozen.
              </p>
              <Button className="mt-3 w-full" onClick={() => router.push(`/research/${run.id}/run`)}>
                Go to collection
              </Button>
            </>
          ) : (
            <>
              <Button className="mt-4 w-full" onClick={approve} disabled={busy || !status?.ready} title={status?.ready ? undefined : "Fix the QA issues first"}>
                Approve 25 prompts
              </Button>
              <Button variant="ghost" className="mt-2 w-full" onClick={() => rebuild(false)} disabled={busy}>
                <Shuffle className="h-4 w-4" /> Write new prompts
              </Button>
            </>
          )}
          {run.promptNote && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{run.promptNote}</p>}
        </Card>

        {palette && (
          <Card>
            <CardHeader
              title="Modifier palette"
              subtitle={palette.source === "ai" ? "Drafted by a free AI. Check it: every prompt is built only from these values." : palette.source === "generic" ? "Generic values: edit them for this keyword." : "Edited by you."}
              action={
                <Button variant="ghost" className="h-8 px-2 text-xs" onClick={() => setShowPalette((v) => !v)}>
                  {showPalette ? "Hide" : locked ? "View" : "Edit"}
                </Button>
              }
            />
            {showPalette && (
              <div className="space-y-3 p-5">
                <label className="block text-xs font-medium text-slate-700">
                  How-to verb
                  <input className={inputCls + " mt-1"} value={verb} disabled={locked} onChange={(e) => setVerb(e.target.value)} />
                </label>
                {PALETTE_COLUMNS.map((c) => (
                  <label key={c.key} className="block text-xs font-medium text-slate-700">
                    {c.label} <span className="font-normal text-slate-400">· {c.hint}</span>
                    <textarea
                      className={inputCls + " mt-1 min-h-[3.5rem]"}
                      value={draft[c.key]}
                      disabled={locked}
                      onChange={(e) => setDraft({ ...draft, [c.key]: e.target.value })}
                    />
                  </label>
                ))}
                {!locked && (
                  <Button className="w-full" onClick={() => rebuild(true)} disabled={busy}>
                    Rebuild prompts from palette
                  </Button>
                )}
                <p className="text-xs text-slate-500">Comma separated. Brand names are removed, except competitors (used only in CMP-04).</p>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function toDraft(p?: Palette): Record<PaletteKey, string> {
  return Object.fromEntries(PALETTE_COLUMNS.map((c) => [c.key, (p?.values[c.key] ?? []).join(", ")])) as Record<PaletteKey, string>;
}
