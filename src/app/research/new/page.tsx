"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { Button, Card, CardHeader, Field, PageHeader, inputCls } from "@/components/ui";
import { DEMO_BRANDS, DEMO_KEYWORDS } from "@/domain/demo/demo-source";
import { DEFAULT_ATTRIBUTES, nearDuplicateKeywords } from "@/domain/prompts/engine";
import { useStore } from "@/client/store";
import { PlatformPicker, type PlatformCaps } from "@/components/platform-picker";
import { MANUAL_PLATFORMS, PLATFORMS, type Brand, type Platform, type TemplateVersion } from "@/domain/types";

const MARKETS = ["India-EN", "US-EN", "UK-EN", "UAE-EN"];
const VERSIONS: { v: TemplateVersion; label: string; hint: string; needsLlm?: boolean }[] = [
  { v: "v3", label: "AI-written (v3)", hint: "Claude rewrites each slot in fresh, natural wording for this client. Every line is checked; failures fall back to the bank.", needsLlm: true },
  { v: "v2", label: "Varied (v2)", hint: "70+ patterns, 7 phrasing styles and personas, picked fresh for each run. Hard for other tools to mirror." },
  { v: "v1", label: "Classic (v1)", hint: "The fixed 25-pattern template. Use it only to compare with older runs." },
];
const emptyComp = () => ({ name: "", domain: "" });

export default function NewResearch() {
  const router = useRouter();
  const { createRun } = useStore();
  const [name, setName] = useState("");
  const [keywords, setKeywords] = useState(["", "", "", "", ""]);
  const [attributes, setAttributes] = useState("");
  const [market, setMarket] = useState("India-EN");
  // Default: every automatic platform, plus the two most used paste-in ones.
  const [platforms, setPlatforms] = useState<Platform[]>(PLATFORMS.filter((p) => !MANUAL_PLATFORMS.includes(p) || p === "ChatGPT" || p === "Perplexity"));
  const [caps, setCaps] = useState<Partial<Record<Platform, PlatformCaps>>>();
  const [client, setClient] = useState({ name: "", domain: "", aliases: "" });
  const [comps, setComps] = useState([emptyComp(), emptyComp(), emptyComp(), emptyComp()]);
  const [touched, setTouched] = useState(false);
  const [version, setVersion] = useState<TemplateVersion>("v2");
  const [busy, setBusy] = useState(false);
  const [llm, setLlm] = useState(false);
  useEffect(() => {
    fetch("/api/capabilities")
      .then((r) => r.json())
      .then((c) => {
        setLlm(!!c.llm);
        if (c.platforms) {
          setCaps(c.platforms);
          setPlatforms((ps) => ps.filter((p) => c.platforms[p]?.available !== false));
        }
        if (c.llm) setVersion("v3");
      })
      .catch(() => {});
  }, []);

  const dupes = useMemo(() => nearDuplicateKeywords(keywords.filter(Boolean)), [keywords]);
  const errors = [
    keywords.some((k) => !k.trim()) && "Enter all 5 keywords.",
    !client.name.trim() && "Enter the client brand name.",
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(client.domain.trim()) && "Enter a valid client domain, for example gardenvareli.com.",
    platforms.length === 0 && "Choose at least one platform.",
  ].filter(Boolean) as string[];

  function fillDemo() {
    setName("Sarees: India-EN");
    setKeywords([...DEMO_KEYWORDS]);
    setAttributes(DEFAULT_ATTRIBUTES.join(", "));
    const c = DEMO_BRANDS.find((b) => b.role === "client")!;
    setClient({ name: c.name, domain: c.domain, aliases: c.aliases.join(", ") });
    setComps(DEMO_BRANDS.filter((b) => b.role === "competitor").map((b) => ({ name: b.name, domain: b.domain })));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (errors.length || busy) return;
    setBusy(true);
    const brands: Brand[] = [
      { name: client.name.trim(), domain: client.domain.trim().toLowerCase(), aliases: client.aliases.split(",").map((s) => s.trim()).filter(Boolean), role: "client" },
      ...comps.filter((c) => c.name.trim() && c.domain.trim()).map((c) => ({ name: c.name.trim(), domain: c.domain.trim().toLowerCase(), aliases: [c.name.trim()], role: "competitor" as const })),
    ];
    const run = await createRun({
      name: name.trim() || `${keywords[0]}: ${market}`,
      keywords: keywords.map((k) => k.trim()),
      attributes: attributes.split(",").map((s) => s.trim()).filter(Boolean),
      market,
      platforms: PLATFORMS.filter((p) => platforms.includes(p)),
      brands,
    }, version).finally(() => setBusy(false));
    router.push(`/research/${run.id}/prompts`);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <PageHeader
        eyebrow="Step 1 of 5"
        title="New research"
        description="Prompts are generated only from the keywords and the shared template. Client and competitor details are used later, only in analysis."
        actions={
          <Button type="button" variant="secondary" onClick={fillDemo}>
            <Sparkles className="h-4 w-4" /> Fill demo values
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Topic" subtitle="Exactly 5 keywords. Each keyword is used once in every intent." />
            <div className="space-y-4 p-5">
              <Field label="Research name">
                <input id="run-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sarees: India-EN" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                {keywords.map((k, i) => (
                  <Field key={i} label={`Keyword ${i + 1}`}>
                    <input
                      id={`kw-${i}`}
                      className={inputCls}
                      value={k}
                      onChange={(e) => setKeywords((ks) => ks.map((x, j) => (j === i ? e.target.value : x)))}
                      placeholder={DEMO_KEYWORDS[i]}
                    />
                  </Field>
                ))}
              </div>
              {dupes.length > 0 && (
                <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Very similar keywords give less varied prompts: {dupes.map(([a, b]) => `"${a}" / "${b}"`).join(", ")}.
                </p>
              )}
              <Field label="Attributes (optional)" hint="Comma separated, e.g. fabrics, price points or occasions. Used in prompts like “silk vs cotton saree”.">
                <input id="attributes" className={inputCls} value={attributes} onChange={(e) => setAttributes(e.target.value)} placeholder={DEFAULT_ATTRIBUTES.join(", ")} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Brands" subtitle="Used only to detect when the client or a competitor is cited or mentioned." />
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Client brand">
                  <input id="client-name" className={inputCls} value={client.name} onChange={(e) => setClient({ ...client, name: e.target.value })} placeholder="Garden Vareli" />
                </Field>
                <Field label="Client domain">
                  <input id="client-domain" className={inputCls} value={client.domain} onChange={(e) => setClient({ ...client, domain: e.target.value })} placeholder="gardenvareli.com" />
                </Field>
                <Field label="Aliases">
                  <input id="client-aliases" className={inputCls} value={client.aliases} onChange={(e) => setClient({ ...client, aliases: e.target.value })} placeholder="Garden, GV" />
                </Field>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800">Competitors (4–5)</p>
                <div className="mt-2 space-y-2">
                  {comps.map((c, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-2">
                      <input id={`comp-name-${i}`} aria-label={`Competitor ${i + 1} name`} className={inputCls} value={c.name} onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`Competitor ${i + 1} name`} />
                      <input id={`comp-domain-${i}`} aria-label={`Competitor ${i + 1} domain`} className={inputCls} value={c.domain} onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, domain: e.target.value } : x)))} placeholder="domain.com" />
                    </div>
                  ))}
                </div>
                {comps.length < 5 && (
                  <Button type="button" variant="ghost" className="mt-2 px-2" onClick={() => setComps([...comps, emptyComp()])}>
                    + Add competitor
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Market" subtitle="Answers differ by country and language." />
            <div className="p-5">
              <select id="market" className={inputCls} value={market} onChange={(e) => setMarket(e.target.value)}>
                {MARKETS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          </Card>
          <Card>
            <CardHeader title="Prompt patterns" subtitle="How the 25 prompts are worded." />
            <ul className="divide-y divide-slate-100">
              {VERSIONS.map((o) => (
                <li key={o.v}>
                  <label className="flex cursor-pointer items-start gap-3 px-5 py-3">
                    <input id={`tv-${o.v}`} type="radio" name="template" className="mt-1 h-4 w-4 accent-indigo-600" checked={version === o.v} disabled={o.needsLlm && !llm} onChange={() => setVersion(o.v)} />
                    <span className={o.needsLlm && !llm ? "opacity-50" : undefined}>
                      <span className="block text-sm font-medium">
                        {o.label}
                        {o.needsLlm && !llm && <span className="ml-1 text-xs font-normal text-slate-500">(set up Claude to enable)</span>}
                      </span>
                      <span className="block text-xs text-slate-500">{o.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
          <PlatformPicker value={platforms} onChange={setPlatforms} caps={caps} />
          {touched && errors.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <ul className="list-disc pl-4">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? (version === "v3" ? "Writing prompts with AI…" : "Generating…") : "Generate 25 prompts"}
          </Button>
        </div>
      </div>
    </form>
  );
}
