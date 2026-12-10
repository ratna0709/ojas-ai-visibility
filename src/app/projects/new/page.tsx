"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { OwnPromptsEditor, type OwnPrompt } from "@/components/own-prompts-editor";
import { Button, Card, CardHeader, Field, PageHeader, cx, inputCls } from "@/components/ui";
import { DEMO_BRANDS } from "@/domain/demo/demo-source";
import type { Schedule } from "@/domain/projects/types";
import { freeTierFit, type Quotas } from "@/domain/projects/usage";
import { MAX_PROMPTS } from "@/domain/prompts/prompt-set";
import { OFFERED_PLATFORMS } from "@/domain/platforms";
import { PlatformPicker, type PlatformCaps } from "@/components/platform-picker";
import { MANUAL_PLATFORMS, type Brand, type Platform } from "@/domain/types";

const MARKETS = ["India-EN", "US-EN", "UK-EN", "UAE-EN"];
const AUTO = OFFERED_PLATFORMS.filter((p) => !MANUAL_PLATFORMS.includes(p));
/** One keyword = 25 template prompts (5 per intent). */
const ECO_PROMPTS = 25;
const emptyComp = () => ({ name: "", domain: "" });

export default function NewProject() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [market, setMarket] = useState("India-EN");
  const [platforms, setPlatforms] = useState<Platform[]>([...AUTO]);
  const [client, setClient] = useState({ name: "", domain: "", aliases: "" });
  const [comps, setComps] = useState([emptyComp(), emptyComp(), emptyComp()]);
  const [keyword, setKeyword] = useState("");
  const [own, setOwn] = useState<OwnPrompt[]>([]);
  const [schedule, setSchedule] = useState<Schedule>("weekly");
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

  const preview = useMemo(() => {
    const generated = keyword.trim() ? ECO_PROMPTS : 0;
    const count = generated + own.length;
    return { count, generated, error: count > MAX_PROMPTS ? `${count} prompts; the limit is ${MAX_PROMPTS}.` : "" };
  }, [keyword, own.length]);

  const fit = useMemo(
    () => (caps && preview.count ? freeTierFit(preview.count, platforms, schedule, caps.geminiRepeats, caps.quotas) : []),
    [caps, preview.count, platforms, schedule],
  );

  function fillDemo() {
    setName("Sarees: India-EN");
    const c = DEMO_BRANDS.find((b) => b.role === "client")!;
    setClient({ name: c.name, domain: c.domain, aliases: c.aliases.join(", ") });
    setComps(DEMO_BRANDS.filter((b) => b.role === "competitor").map((b) => ({ name: b.name, domain: b.domain })));
    setKeyword("saree");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (preview.error || !preview.count) return setError(preview.error || "Enter the keyword (or add at least one own prompt).");
    if (!client.name.trim() || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(client.domain.trim())) return setError("Enter the client brand and a valid domain.");
    setBusy(true);
    const brands: Brand[] = [
      { name: client.name.trim(), domain: client.domain.trim().toLowerCase(), aliases: client.aliases.split(",").map((s) => s.trim()).filter(Boolean), role: "client" },
      ...comps.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), domain: c.domain.trim().toLowerCase(), aliases: [], role: "competitor" as const })),
    ];
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() || `${keyword.trim()}: ${market}`, market, platforms, brands, keyword: keyword.trim() || undefined, topics: [], customPrompts: own, attributes: [], schedule, wording: "bank" }),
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
        description="One keyword gives 25 non-branded prompts, 5 per intent, from the fixed template. Each check rewords them with new palette values; the 25 slots stay fixed, so trends compare like with like."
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
              title="Keyword"
              subtitle="One product or category noun. A free AI drafts its modifiers once; rules build and check the 25 prompts."
              action={<span className="tabular text-sm font-medium text-slate-700">{preview.count} / {MAX_PROMPTS} prompts</span>}
            />
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label="Keyword">
                <input aria-label="Keyword" className={inputCls} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="saree" />
              </Field>
              <Field label="Project name">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sarees: India-EN" />
              </Field>
              {preview.error && <p className="text-sm text-rose-600 sm:col-span-2">{preview.error}</p>}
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
            <CardHeader title="Schedule" subtitle="Each check rewords the 25 prompts (same intents and slots), so results do not depend on one phrasing." />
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
