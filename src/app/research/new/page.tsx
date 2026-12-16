"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { Button, Card, CardHeader, Field, inputCls } from "@/components/ui";
import { DEMO_KEYWORDS } from "@/domain/demo/demo-source";
import { useStore } from "@/client/store";
import { PlatformPicker, type PlatformCaps } from "@/components/platform-picker";
import { OFFERED_PLATFORMS } from "@/domain/platforms";
import { MANUAL_PLATFORMS, PLATFORMS, type Brand, type Platform } from "@/domain/types";

const MARKETS = ["India-EN", "US-EN", "UK-EN", "UAE-EN"];
const POPULAR_KEYWORDS = ["Skincare", "Fitness", "Tech", "Travel", "Fashion"];
const emptyComp = () => ({ name: "", domain: "" });

const FORM_KEY = "prompt-radar:new-check";

function NewResearchForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialKeyword = searchParams.get("keyword") ?? "";
  const { createRun } = useStore();
  const [name, setName] = useState("");
  const [keyword, setKeyword] = useState(initialKeyword);
  const [market, setMarket] = useState("India-EN");
  const [platforms, setPlatforms] = useState<Platform[]>(
    OFFERED_PLATFORMS.filter((p) => !MANUAL_PLATFORMS.includes(p) || p === "ChatGPT" || p === "Perplexity"),
  );
  const [caps, setCaps] = useState<Partial<Record<Platform, PlatformCaps>>>();
  const [client, setClient] = useState({ name: "", domain: "", aliases: "" });
  const [comps, setComps] = useState([emptyComp(), emptyComp(), emptyComp(), emptyComp()]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    if (initialKeyword) setKeyword(initialKeyword);
  }, [initialKeyword]);

  useEffect(() => {
    fetch("/api/capabilities")
      .then((r) => r.json())
      .then((c) => {
        if (c.platforms) {
          setCaps(c.platforms);
          setPlatforms((ps) => ps.filter((p) => c.platforms[p]?.available !== false));
        }
      })
      .catch(() => {});
  }, []);

  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(FORM_KEY) ?? "null");
      if (saved) {
        setName(saved.name ?? "");
        if (!initialKeyword) setKeyword(saved.keyword ?? "");
        setMarket(saved.market ?? "India-EN");
        if (saved.client) setClient(saved.client);
        if (Array.isArray(saved.comps) && saved.comps.length) setComps(saved.comps);
        const kept = Array.isArray(saved.platforms) ? saved.platforms.filter((p: Platform) => OFFERED_PLATFORMS.includes(p)) : [];
        if (kept.length) setPlatforms(kept);
      }
    } catch {}
    setRestored(true);
  }, [initialKeyword]);

  useEffect(() => {
    if (restored) sessionStorage.setItem(FORM_KEY, JSON.stringify({ name, keyword, market, client, comps, platforms }));
  }, [restored, name, keyword, market, client, comps, platforms]);

  const errors = [
    !keyword.trim() && "Enter the keyword.",
    !client.name.trim() && "Enter the client brand name.",
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(client.domain.trim()) && "Enter a valid client domain, for example gardenvareli.com.",
    platforms.length === 0 && "Choose at least one platform.",
  ].filter(Boolean) as string[];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setFailed("");
    if (errors.length || busy) {
      document.getElementById("form-errors")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    const brands: Brand[] = [
      {
        name: client.name.trim(),
        domain: client.domain.trim().toLowerCase(),
        aliases: client.aliases.split(",").map((s) => s.trim()).filter(Boolean),
        role: "client",
      },
      ...comps
        .filter((c) => c.name.trim() && c.domain.trim())
        .map((c) => ({
          name: c.name.trim(),
          domain: c.domain.trim().toLowerCase(),
          aliases: [c.name.trim()],
          role: "competitor" as const,
        })),
    ];
    try {
      const run = await createRun(
        {
          name: name.trim() || `${keyword.trim()}: ${market}`,
          keywords: [keyword.trim()],
          attributes: [],
          market,
          platforms: PLATFORMS.filter((p) => platforms.includes(p)),
          brands,
        },
        "eco",
      );
      router.push(`/research/${run.id}/prompts`);
    } catch (err) {
      const why = err instanceof Error ? err.message.replace(/^POST \/api\/runs: /, "") : "";
      setFailed(`Could not build the prompts${why ? ` (${why === "504" ? "the server took too long" : `error ${why}`})` : ""}. Try again.`);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Reference-inspired Keyword Hero Card */}
          <Card className="p-6 sm:p-7">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Start a New Analysis
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Enter a keyword to explore your brand&apos;s presence across AI platforms. OJAS writes 25 real customer questions from it.
            </p>

            <div className="mt-5 flex items-center gap-2 rounded-full border border-slate-200/90 bg-white p-1.5 pl-4 shadow-sm focus-within:border-[#2b7a91] focus-within:ring-2 focus-within:ring-[#2b7a91]/15">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                id="kw-0"
                className="h-9 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder={`e.g. ${DEMO_KEYWORDS[0]}, skincare, fitness, travel...`}
              />
              <button
                type="submit"
                disabled={busy}
                aria-label="Generate 25 prompts"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-r from-[#2b7a91] to-[#348ba3] text-white shadow-sm transition-transform hover:scale-105 disabled:opacity-50"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Popular Searches:</span>
              {POPULAR_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setKeyword(kw)}
                  className="rounded-full border border-slate-200/90 bg-white/80 px-3 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-[#2b7a91]/40 hover:bg-[#e2f2f7]/60 hover:text-[#1b5e73]"
                >
                  {kw}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <Field label="Research name (optional)">
                <input
                  id="run-name"
                  className={inputCls}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sarees: India-EN"
                />
              </Field>
              <Field label="Market">
                <select id="market" className={inputCls} value={market} onChange={(e) => setMarket(e.target.value)}>
                  {MARKETS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Brands" subtitle="Used only to detect when the client or a competitor is cited or mentioned." />
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Client brand">
                  <input
                    id="client-name"
                    className={inputCls}
                    value={client.name}
                    onChange={(e) => setClient({ ...client, name: e.target.value })}
                    placeholder="Garden Vareli"
                  />
                </Field>
                <Field label="Client domain">
                  <input
                    id="client-domain"
                    className={inputCls}
                    value={client.domain}
                    onChange={(e) => setClient({ ...client, domain: e.target.value })}
                    placeholder="gardenvareli.com"
                  />
                </Field>
                <Field label="Aliases">
                  <input
                    id="client-aliases"
                    className={inputCls}
                    value={client.aliases}
                    onChange={(e) => setClient({ ...client, aliases: e.target.value })}
                    placeholder="Garden, GV"
                  />
                </Field>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800">Competitors (4–5)</p>
                <div className="mt-2 space-y-2">
                  {comps.map((c, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-2">
                      <input
                        id={`comp-name-${i}`}
                        aria-label={`Competitor ${i + 1} name`}
                        className={inputCls}
                        value={c.name}
                        onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                        placeholder={`Competitor ${i + 1} name`}
                      />
                      <input
                        id={`comp-domain-${i}`}
                        aria-label={`Competitor ${i + 1} domain`}
                        className={inputCls}
                        value={c.domain}
                        onChange={(e) => setComps((cs) => cs.map((x, j) => (j === i ? { ...x, domain: e.target.value } : x)))}
                        placeholder="domain.com"
                      />
                    </div>
                  ))}
                </div>
                {comps.length < 5 && (
                  <Button type="button" variant="ghost" className="mt-2 px-3" onClick={() => setComps([...comps, emptyComp()])}>
                    + Add competitor
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Right column: AI Platforms card + submit */}
        <div className="space-y-5">
          <PlatformPicker value={platforms} onChange={setPlatforms} caps={caps} />
          {failed && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {failed}
            </div>
          )}
          {touched && errors.length > 0 && (
            <div id="form-errors" role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <p className="font-medium">Fill these first:</p>
              <ul className="list-disc pl-4">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          <Button type="submit" className="h-11 w-full text-sm font-semibold" disabled={busy}>
            {busy ? "Building palette and prompts…" : "Generate 25 prompts"}
            {!busy && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function NewResearch() {
  return (
    <Suspense>
      <NewResearchForm />
    </Suspense>
  );
}
