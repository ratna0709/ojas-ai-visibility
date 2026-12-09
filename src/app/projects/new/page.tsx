"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import { OwnPromptsEditor, type OwnPrompt } from "@/components/own-prompts-editor";
import { Button, Card, CardHeader, Field, PageHeader, cx, inputCls } from "@/components/ui";
import { DEMO_BRANDS } from "@/domain/demo/demo-source";
import type { Schedule } from "@/domain/projects/types";
import { freeTierFit, type Quotas } from "@/domain/projects/usage";
import { MAX_KEYWORDS_PER_TOPIC, MAX_PROMPTS, slotsFor, type Topic } from "@/domain/prompts/prompt-set";
import { PlatformPicker, type PlatformCaps } from "@/components/platform-picker";
import { MANUAL_PLATFORMS, PLATFORMS, type Brand, type Platform } from "@/domain/types";

const MARKETS = ["India-EN", "US-EN", "UK-EN", "UAE-EN"];
const AUTO = PLATFORMS.filter((p) => !MANUAL_PLATFORMS.includes(p));
type TopicForm = { name: string; keywords: string };
const emptyComp = () => ({ name: "", domain: "" });

const DEMO_TOPICS: TopicForm[] = [
  { name: "Silk sarees", keywords: "silk saree, banarasi saree, kanjivaram saree" },
  { name: "Buying online", keywords: "sarees online, designer saree, saree shop" },
  { name: "Occasion wear", keywords: "wedding saree, party wear saree" },
];

export default function NewProject() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [market, setMarket] = useState("India-EN");
  const [platforms, setPlatforms] = useState<Platform[]>([...AUTO]);
  const [client, setClient] = useState({ name: "", domain: "", aliases: "" });
  const [comps, setComps] = useState([emptyComp(), emptyComp(), emptyComp()]);
  const [topics, setTopics] = useState<TopicForm[]>([{ name: "", keywords: "" }]);
  const [own, setOwn] = useState<OwnPrompt[]>([]);
  const [attributes, setAttributes] = useState("");
  const [schedule, setSchedule] = useState<Schedule>("weekly");
  const [wording, setWording] = useState<"bank" | "ai">("bank");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [caps, setCaps] = useState<{ quotas: Quotas; geminiRepeats: number; llm: boolean; platforms?: Partial<Record<Platform, PlatformCaps>> } | null>(null);
  useEffect(() => {
    fetch("/api/capabilities")
      .then((r) => r.json())
      .then((c) => {
        setCaps(c);
        // Start with every connected automatic platform ticked.
        if (c?.platforms) setPlatforms((ps) => ps.filter((p) => c.platforms[p]?.available !== false));
      })
      .catch(() => {});
  }, []);

  const parsed: Topic[] = useMemo(
    () => topics.filter((t) => t.name.trim() || t.keywords.trim()).map((t) => ({ name: t.name.trim(), keywords: t.keywords.split(",").map((k) => k.trim()).filter(Boolean) })),
    [topics],
  );
  const preview = useMemo(() => {
    try {
      const generated = parsed.length ? slotsFor(parsed).length : 0;
      const count = generated + own.length;
      return { count, generated, error: count > MAX_PROMPTS ? `${count} prompts; the limit is ${MAX_PROMPTS}.` : "" };
    } catch (e) {
      return { count: own.length, generated: 0, error: (e as Error).message };
    }
  }, [parsed, own.length]);

  const fit = useMemo(
    () => (caps && preview.count ? freeTierFit(preview.count, platforms, schedule, caps.geminiRepeats, caps.quotas) : []),
    [caps, preview.count, platforms, schedule],
  );

  function fillDemo() {
    setName("Sarees: India-EN");
    const c = DEMO_BRANDS.find((b) => b.role === "client")!;
    setClient({ name: c.name, domain: c.domain, aliases: c.aliases.join(", ") });
    setComps(DEMO_BRANDS.filter((b) => b.role === "competitor").map((b) => ({ name: b.name, domain: b.domain })));
    setTopics(DEMO_TOPICS);
    setAttributes("silk, georgette, chiffon, linen");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (preview.error || !preview.count) return setError(preview.error || "Add a topic with keywords or at least one own prompt.");
    if (!client.name.trim() || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(client.domain.trim())) return setError("Enter the client brand and a valid domain.");
    setBusy(true);
    const brands: Brand[] = [
      { name: client.name.trim(), domain: client.domain.trim().toLowerCase(), aliases: client.aliases.split(",").map((s) => s.trim()).filter(Boolean), role: "client" },
      ...comps.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), domain: c.domain.trim().toLowerCase(), aliases: [], role: "competitor" as const })),
    ];
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, market, platforms, brands, topics: parsed, customPrompts: own, attributes: attributes.split(",").map((s) => s.trim()).filter(Boolean), schedule, wording }),
    });
    const body = await res.json();
    if (!res.ok) {
      setBusy(false);
      return setError(body.error ?? "Could not create the project");
    }
    // Start the first check straight away; the schedule continues from it.
    await fetch(`/api/projects/${body.id}/checks`, { method: "POST" });
    router.push(`/projects/${body.id}`);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <PageHeader
        title="New project"
        description="Group the client's questions into topics. Each topic's keywords are asked across all five intents, up to 100 prompts in total."
        actions={
          <Button type="button" variant="secondary" onClick={fillDemo}>
            <Sparkles className="h-4 w-4" /> Fill demo values
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Topics"
              subtitle={`Up to ${MAX_KEYWORDS_PER_TOPIC} keywords per topic, comma separated. Each keyword × 5 intents = 5 prompts.`}
              action={
                <span className={cx("tabular text-sm font-medium", preview.error || preview.count > MAX_PROMPTS ? "text-rose-600" : "text-slate-700")}>
                  {preview.count} / {MAX_PROMPTS} prompts
                </span>
              }
            />
            <div className="space-y-3 p-5">
              <Field label="Project name">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sarees: India-EN" />
              </Field>
              {topics.map((t, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <input aria-label={`Topic ${i + 1} name`} className={inputCls} value={t.name} placeholder="Topic name" onChange={(e) => setTopics((ts) => ts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Topic ${i + 1} keywords`} className={inputCls} value={t.keywords} placeholder="keyword one, keyword two" onChange={(e) => setTopics((ts) => ts.map((x, j) => (j === i ? { ...x, keywords: e.target.value } : x)))} />
                  <Button type="button" variant="ghost" aria-label="Remove topic" onClick={() => setTopics((ts) => ts.filter((_, j) => j !== i))} disabled={topics.length === 1}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {preview.error && <p className="text-sm text-rose-600">{preview.error}</p>}
              <Button type="button" variant="ghost" className="px-2" onClick={() => setTopics([...topics, { name: "", keywords: "" }])}>
                + Add topic
              </Button>
              <Field label="Attributes (optional)" hint="Comma separated: materials, price points, occasions. Mixed into the wording.">
                <input className={inputCls} value={attributes} onChange={(e) => setAttributes(e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Own prompts (optional)"
              subtitle="Questions you already know people ask: from the client, Search Console, Reddit or sales calls. Asked word for word on every check, never reworded."
            />
            <div className="p-5">
              <OwnPromptsEditor
                value={own}
                onChange={setOwn}
                room={MAX_PROMPTS - preview.generated - own.length}
                brands={[{ name: client.name, domain: client.domain, aliases: client.aliases.split(",").map((s) => s.trim()).filter(Boolean), role: "client" }, ...comps.filter((c) => c.name.trim()).map((c) => ({ name: c.name, domain: c.domain, aliases: [], role: "competitor" as const }))]}
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Brands" subtitle="Used only in analysis, never inside prompts." />
            <div className="space-y-3 p-5">
              <div className="grid gap-2 sm:grid-cols-3">
                <input aria-label="Client brand" className={inputCls} value={client.name} placeholder="Client brand" onChange={(e) => setClient({ ...client, name: e.target.value })} />
                <input aria-label="Client domain" className={inputCls} value={client.domain} placeholder="client.com" onChange={(e) => setClient({ ...client, domain: e.target.value })} />
                <input aria-label="Client aliases" className={inputCls} value={client.aliases} placeholder="Aliases, comma separated" onChange={(e) => setClient({ ...client, aliases: e.target.value })} />
              </div>
              {comps.map((c, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-2">
                  <input aria-label={`Competitor ${i + 1} name`} className={inputCls} value={c.name} placeholder={`Competitor ${i + 1}`} onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Competitor ${i + 1} domain`} className={inputCls} value={c.domain} placeholder="domain.com" onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, domain: e.target.value } : x)))} />
                </div>
              ))}
              {comps.length < 8 && (
                <Button type="button" variant="ghost" className="px-2" onClick={() => setComps([...comps, emptyComp()])}>
                  + Add competitor
                </Button>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Schedule" subtitle="Each check asks every prompt in fresh wording." />
            <div className="space-y-3 p-5">
              <select aria-label="Schedule" className={inputCls} value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)}>
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="off">Manual only</option>
              </select>
              <select aria-label="Market" className={inputCls} value={market} onChange={(e) => setMarket(e.target.value)}>
                {MARKETS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              {caps?.llm && (
                <select aria-label="Wording" className={inputCls} value={wording} onChange={(e) => setWording(e.target.value as "bank" | "ai")}>
                  <option value="bank">Varied pattern bank (free)</option>
                  <option value="ai">AI-written (paid Claude usage)</option>
                </select>
              )}
            </div>
          </Card>
          <PlatformPicker value={platforms} onChange={setPlatforms} caps={caps?.platforms} />
          {fit.length > 0 && (
            <Card>
              <CardHeader title="Free-tier usage" subtitle="Requests are capped at the free limits; nothing runs into paid usage." />
              <ul className="space-y-2 p-5 text-sm">
                {fit.map((f) => (
                  <li key={f.provider} className={f.ok ? "text-emerald-800" : "text-amber-800"}>
                    {f.text}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Creating…" : `Create project and run first check`}
          </Button>
        </div>
      </div>
    </form>
  );
}
