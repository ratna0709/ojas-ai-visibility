"use client";

import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangle, Lock, RotateCcw, Shuffle } from "lucide-react";
import { Badge, Button, Card, CardHeader, inputCls } from "@/components/ui";
import { classifyIntent, diversityReport } from "@/domain/prompts/engine";
import { useStore } from "@/client/store";
import { EcoPrompts } from "@/components/eco-prompts";
import { INTENTS } from "@/domain/types";

const INTENT_HELP: Record<string, string> = {
  Informational: "To learn or understand",
  Comparative: "To compare named options",
  Instructional: "To learn how to do something",
  Commercial: "To research before buying",
  Transactional: "Ready to buy",
};

export default function PromptsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { getRun, updateRun, regeneratePrompts } = useStore();
  const run = getRun(id)!;
  const [edits, setEdits] = useState<Record<string, string>>({});
  const locked = run.status !== "draft";
  const version = run.templateVersion ?? "v1";
  const [busy, setBusy] = useState(false);
  const div = useMemo(() => diversityReport(run.prompts, run.setup.keywords, run.setup.attributes), [run.prompts, run.setup.keywords, run.setup.attributes]);

  const textOf = (pid: string, fallback: string) => edits[pid] ?? fallback;
  const mismatches = run.prompts.filter((p) => classifyIntent(textOf(p.id, p.text)) !== p.intent);

  async function approve() {
    setBusy(true);
    try {
      await updateRun(run.id, {
        prompts: run.prompts.map((p) => ({ ...p, text: textOf(p.id, p.text).trim() || p.text })),
        status: "prompts-approved",
      });
      router.push(`/research/${run.id}/run`);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate(v = version) {
    setBusy(true);
    setEdits({});
    await regeneratePrompts(run.id, v).finally(() => setBusy(false));
  }

  if (version === "eco") return <EcoPrompts run={run} />;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        {INTENTS.map((intent) => (
          <Card key={intent}>
            <CardHeader title={intent} subtitle={INTENT_HELP[intent]} action={<Badge tone="indigo">{run.prompts.filter((p) => p.intent === intent).length} prompts</Badge>} />
            <ul className="divide-y divide-slate-100">
              {run.prompts
                .filter((p) => p.intent === intent)
                .map((p) => {
                  const text = textOf(p.id, p.text);
                  const detected = classifyIntent(text);
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <span className="tabular w-9 text-xs font-medium text-slate-400">{p.id}</span>
                      {locked ? (
                        <span className="min-w-0 flex-1 text-sm text-slate-800">{p.text}</span>
                      ) : (
                        <input
                          id={`prompt-${p.id}`}
                          aria-label={`Prompt ${p.id}`}
                          className={inputCls + " min-w-0 flex-1"}
                          value={text}
                          onChange={(e) => setEdits({ ...edits, [p.id]: e.target.value })}
                        />
                      )}
                      {p.keyword && <Badge>{p.keyword}</Badge>}
                      {p.style && p.style !== "template" && p.style !== "custom" && <Badge tone="sky">{p.style}</Badge>}
                      {p.origin === "custom" && <Badge tone="green">Own{p.source ? `: ${p.source}` : ""}</Badge>}
                      {p.branded && <Badge tone="amber">Branded, not in visibility</Badge>}
                      {p.origin === "llm" && <Badge tone="indigo">AI</Badge>}
                      {detected !== p.intent && (
                        <Badge tone="amber">
                          <AlertTriangle className="h-3 w-3" /> reads as {detected}
                        </Badge>
                      )}
                    </li>
                  );
                })}
            </ul>
          </Card>
        ))}
      </div>

      <div className="space-y-4 lg:sticky lg:top-8 lg:self-start">
        <Card className="p-5">
          {locked ? (
            <>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="h-4 w-4 text-slate-500" /> Prompt set frozen
              </div>
              <p className="mt-2 text-sm text-slate-600">Approved prompts are saved so monthly re-runs use identical wording.</p>
              <Button className="mt-4 w-full" onClick={() => router.push(`/research/${run.id}/run`)}>
                Go to collection
              </Button>
            </>
          ) : (
            <>
              <div className="text-sm font-semibold">Review and approve</div>
              <p className="mt-2 text-sm text-slate-600">
                Edit any prompt so it sounds like a real person. If an edit changes the intent, it is flagged.
              </p>
              {mismatches.length > 0 && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {mismatches.length} prompt{mismatches.length > 1 ? "s read" : " reads"} as a different intent. Reword or keep as is.
                </p>
              )}
              <Button className="mt-4 w-full" onClick={approve} disabled={busy}>
                Approve 25 prompts
              </Button>
              <Button variant="ghost" className="mt-2 w-full" onClick={() => regenerate()} disabled={busy}>
                {version === "v1" ? <RotateCcw className="h-4 w-4" /> : <Shuffle className="h-4 w-4" />}
                {version === "v1" ? " Regenerate from template" : version === "v3" ? " Rewrite with AI again" : " Reshuffle patterns"}
              </Button>
              {run.promptNote && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{run.promptNote}</p>}
              <div className="mt-2 grid grid-cols-3 gap-1">
                {(["v3", "v2", "v1"] as const).map((v) => (
                  <Button key={v} variant={v === version ? "secondary" : "ghost"} className="h-8 text-xs" onClick={() => regenerate(v)} disabled={busy}>
                    {v === "v3" ? "AI v3" : v === "v2" ? "Bank v2" : "Fixed v1"}
                  </Button>
                ))}
              </div>
            </>
          )}
        </Card>
        <Card className="p-5 text-sm text-slate-600">
          <div className="font-semibold text-slate-900">How prompts are built</div>
          {version === "v3" ? (
            <p className="mt-2">
              AI-written v3: the v2 slots (intent, keyword, style) are rewritten by Claude in natural wording for this run. Each prompt is checked in code: it must include its keyword, name no
              brand, stay under 40 words and not repeat another prompt. A prompt that fails keeps its bank wording. Prompts marked AI were accepted.
            </p>
          ) : version === "v2" ? (
            <p className="mt-2">
              Varied v2: 5 patterns per intent picked from a bank of {div.bankSize}, each in a different phrasing style, some with a persona. The pick uses a seed stored on this run, so
              other clients with the same keywords get different prompts, while monthly re-runs of this run reuse the approved wording.
            </p>
          ) : (
            <p className="mt-2">
              Classic v1: 5 fixed patterns per intent. Same inputs always give the same prompts, so other tools that learn this template can mirror it.
            </p>
          )}
          <p className="mt-2">
            Each keyword appears once in every intent: pattern <em>p</em> in intent <em>i</em> uses keyword <code className="rounded bg-slate-100 px-1">(p + i) mod 5</code>.
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <dt>Phrasing styles</dt>
            <dd className="tabular text-right font-medium text-slate-900">{div.distinctStyles}</dd>
            <dt>With persona</dt>
            <dd className="tabular text-right font-medium text-slate-900">{div.withPersona} / {run.prompts.length}</dd>
            <dt>Same as fixed template</dt>
            <dd className="tabular text-right font-medium text-slate-900">{Math.round(div.overlapWithV1 * 100)}%</dd>
            <dt>Avg. similarity between prompts</dt>
            <dd className="tabular text-right font-medium text-slate-900">{Math.round(div.avgSimilarity * 100)}%</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}
