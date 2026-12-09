"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccuracyCard } from "@/components/accuracy-card";
import { Badge, Button, Card, CardHeader, cx, inputCls } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import type { Accuracy } from "@/domain/review/accuracy";
import type { BrandLabel, Review, Tone } from "@/domain/review/types";
import { SOURCE_TYPES, type SourceType } from "@/domain/types";

const NAME_KEY = "pr-reviewer";

function Choice<T extends string | boolean>({ value, options, onChange, label }: { value: T | undefined; options: { v: T; text: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <span role="group" aria-label={label} className="inline-flex overflow-hidden rounded-lg border border-slate-300">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={value === o.v}
          className={cx("px-2.5 py-1 text-xs", value === o.v ? "bg-indigo-600 text-white" : "bg-white text-slate-700 hover:bg-slate-100")}
          onClick={() => onChange(o.v)}
        >
          {o.text}
        </button>
      ))}
    </span>
  );
}

/**
 * Review answers by hand, without seeing the tool's own calls, so the tool's accuracy can
 * be measured against people. Two reviewers per answer give a firmer reference.
 */
export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const responses = useResponses(run);
  const [reviewer, setReviewer] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [acc, setAcc] = useState<Accuracy | null>(null);
  const [index, setIndex] = useState(0);
  const [brands, setBrands] = useState<Record<string, BrandLabel>>({});
  const [sources, setSources] = useState<Record<string, SourceType>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setReviewer(localStorage.getItem(NAME_KEY) ?? ""), []);
  const load = useCallback(async () => {
    const res = await fetch(`/api/runs/${id}/reviews`, { cache: "no-store" });
    if (!res.ok) return;
    const j = await res.json();
    setReviews(j.reviews);
    setAcc(j.accuracy);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  // Answers with text, in a fixed order, so two reviewers see the same list.
  const list = useMemo(() => responses.filter((r) => r.aioPresent && r.answer.trim()).sort((a, b) => a.id.localeCompare(b.id)), [responses]);
  const me = reviewer.trim();
  const mine = useMemo(() => new Map(reviews.filter((r) => r.reviewer === me).map((r) => [r.responseId, r])), [reviews, me]);
  const current = list[index];
  const pm = useMemo(() => new Map(run.prompts.map((p) => [p.id, p])), [run.prompts]);

  // Open an answer: show my earlier review of it, or a blank form.
  useEffect(() => {
    if (!current) return;
    const prior = mine.get(current.id);
    setBrands(prior?.brands ?? {});
    setSources(prior?.sources ?? Object.fromEntries(current.citations.map((c) => [String(c.position), c.sourceType])));
    setError("");
  }, [current, mine]);

  if (run.isDemo) return <p className="text-sm text-slate-600">The demo run holds made-up answers. Open a real check to review its answers.</p>;
  if (!list.length) return <p className="text-sm text-slate-600">There are no answers to review yet.</p>;

  const setBrand = (name: string, patch: Partial<BrandLabel>) => setBrands((b) => ({ ...b, [name]: { ...(b[name] ?? { named: false }), ...patch } as BrandLabel }));
  const firstOpen = () => {
    const i = list.findIndex((r) => !mine.has(r.id));
    setIndex(i < 0 ? 0 : i);
  };

  async function save() {
    if (!me) return setError("Enter your name first, so your reviews are kept apart from others'.");
    setBusy(true);
    setError("");
    localStorage.setItem(NAME_KEY, me);
    const res = await fetch(`/api/runs/${id}/reviews`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ responseId: current.id, reviewer: me, brands, sources }) });
    setBusy(false);
    if (!res.ok) return setError((await res.json()).error ?? "Could not save");
    await load();
    const next = list.findIndex((r, i) => i > index && !mine.has(r.id));
    if (next >= 0) setIndex(next);
    else if (index < list.length - 1) setIndex(index + 1);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Review answers"
          subtitle="Read each answer and mark what it says about every brand. The tool's own calls are hidden while you review, so your reading is independent. Two reviewers per answer give the firmest score."
          action={
            <div className="flex items-center gap-2">
              <input aria-label="Your name" className={inputCls + " w-40"} placeholder="Your name" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
              <Button variant="secondary" onClick={firstOpen}>
                Next unreviewed
              </Button>
            </div>
          }
        />
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3 text-sm">
          <Button variant="ghost" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            Previous
          </Button>
          <span className="tabular">
            Answer {index + 1} of {list.length}
          </span>
          <Button variant="ghost" disabled={index >= list.length - 1} onClick={() => setIndex(index + 1)}>
            Next
          </Button>
          <Badge tone="indigo">{current.platform}</Badge>
          {mine.has(current.id) ? <Badge tone="green">reviewed by you</Badge> : <Badge>not reviewed by you</Badge>}
          <span className="ml-auto text-xs text-slate-500">
            You have reviewed {mine.size} of {list.length}
          </span>
        </div>
        <div className="grid gap-0 lg:grid-cols-2">
          <div className="border-b border-slate-100 p-5 lg:border-b-0 lg:border-r">
            <p className="text-xs font-medium text-slate-500">Prompt</p>
            <p className="mb-3 text-sm font-medium">{pm.get(current.promptId)?.text}</p>
            <p className="text-xs font-medium text-slate-500">Answer</p>
            <div className="mt-1 max-h-[32rem] overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm leading-relaxed">{current.answer}</div>
          </div>
          <div className="space-y-5 p-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium">Brands</p>
                <button type="button" className="text-xs text-indigo-700 hover:underline" onClick={() => setBrands(Object.fromEntries(run.setup.brands.map((b) => [b.name, { named: false }])))}>
                  None of them are named
                </button>
              </div>
              <ul className="space-y-3">
                {run.setup.brands.map((b) => {
                  const l = brands[b.name];
                  return (
                    <li key={b.name} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="w-28 text-sm font-medium">{b.name}</span>
                        <Choice label={`${b.name} named`} value={l?.named} options={[{ v: true, text: "Named" }, { v: false, text: "Not named" }]} onChange={(v) => setBrand(b.name, v ? { named: true } : { named: false, recommended: undefined, tone: undefined })} />
                      </div>
                      {l?.named && (
                        <div className="mt-2 flex flex-wrap items-center gap-3 pl-[7.75rem]">
                          <Choice label={`${b.name} recommended`} value={l.recommended} options={[{ v: true, text: "Recommended" }, { v: false, text: "Only mentioned" }]} onChange={(v) => setBrand(b.name, { recommended: v })} />
                          <Choice<Tone> label={`${b.name} tone`} value={l.tone} options={[{ v: "positive", text: "Positive" }, { v: "neutral", text: "Neutral" }, { v: "negative", text: "Negative" }]} onChange={(v) => setBrand(b.name, { tone: v })} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-slate-500">
                Recommended = the answer puts the brand forward as a choice. Only mentioned = named in passing or as an example. Tone = how the answer speaks about the brand.
              </p>
            </div>
            {current.citations.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">Cited websites: correct the type where it is wrong</p>
                <ul className="space-y-2">
                  {current.citations.map((c) => (
                    <li key={c.position} className="flex items-center gap-3 text-sm">
                      <a className="min-w-0 flex-1 truncate text-indigo-700 hover:underline" href={/^https?:/.test(c.url) ? c.url : `https://${c.url}`} target="_blank" rel="noreferrer" title={c.title}>
                        {c.domain}
                        <span className="ml-2 text-xs text-slate-500">{c.title !== c.url ? c.title : ""}</span>
                      </a>
                      <select aria-label={`Type of ${c.domain}`} className={inputCls + " w-48"} value={sources[String(c.position)] ?? c.sourceType} onChange={(e) => setSources((s) => ({ ...s, [String(c.position)]: e.target.value as SourceType }))}>
                        {SOURCE_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
            <Button onClick={save} disabled={busy} className="w-full">
              {busy ? "Saving…" : "Save and go to next"}
            </Button>
          </div>
        </div>
      </Card>
      {acc && <AccuracyCard accuracy={acc} title="Accuracy on this check" />}
    </div>
  );
}
