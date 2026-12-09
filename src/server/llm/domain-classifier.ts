/**
 * LLM tier of the citation classifier. Cheaper tiers run first (brand, Domain Dictionary,
 * URL rules); only domains still "Other" come here. Answers are cached on disk and shared
 * by every run, so each new domain is paid for once.
 */
import { promises as fs } from "fs";
import path from "path";
import { lazySchema } from "./runtime";
import { pageTypeFor } from "@/domain/classification/classify";
import { SOURCE_TYPES, type Response, type SourceType } from "@/domain/types";
import { config } from "@/server/config";
import { LlmError, llmEnabled, structured } from "./client";

const LLM_TYPES = SOURCE_TYPES.filter((t) => t !== "Client site" && t !== "Competitor site") as [SourceType, ...SourceType[]];
const Output = lazySchema((z) => z.object({
  results: z.array(z.object({ domain: z.string(), sourceType: z.enum(LLM_TYPES), confidence: z.number() })),
}));

type Entry = { sourceType: SourceType; confidence: number };
const FILE = path.join(config.dataDir, "domain-cache.json");
const g = globalThis as { __prDomainCache?: { map: Map<string, Entry>; loaded: boolean; pending: Map<string, Promise<void>> } };
const cache = (g.__prDomainCache ??= { map: new Map(), loaded: false, pending: new Map() });

async function load() {
  if (cache.loaded) return;
  cache.loaded = true;
  try {
    const obj = JSON.parse(await fs.readFile(FILE, "utf8")) as Record<string, Entry>;
    for (const [k, v] of Object.entries(obj)) cache.map.set(k, v);
  } catch {
    /* no cache yet */
  }
}

async function save() {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(Object.fromEntries(cache.map), null, 1));
  await fs.rename(tmp, FILE);
}

const SYSTEM = `You classify websites that AI assistants cite as sources. For each domain pick the single best source type:
Marketplace (multi-seller shopping site), Editorial / Publisher (magazine, blog, review or listicle site), UGC / Forum (user discussions, Q&A, reviews by users),
Video, Social, Reference (encyclopedia, dictionary, how-to reference), News / PR (news outlet or press release site), Institutional (government, university, NGO, trade body), Other.
A single brand's own store is Other. Confidence is 0 to 1; use below 0.7 when you are guessing from the name alone.`;

/** Classify domains not seen before (one batched call), then return cached answers. */
export async function classifyUnknown(domains: string[]): Promise<Map<string, Entry>> {
  await load();
  const todo = [...new Set(domains)].filter((d) => !cache.map.has(d) && !cache.pending.has(d));
  if (todo.length && llmEnabled()) {
    const job = structured({ schema: Output(), system: SYSTEM, user: JSON.stringify({ domains: todo }), effort: "low", maxTokens: 4000 })
      .then(async ({ data }) => {
        for (const r of data.results) if (todo.includes(r.domain)) cache.map.set(r.domain, { sourceType: r.sourceType, confidence: Math.max(0, Math.min(1, r.confidence)) });
        await save();
      })
      .catch((e) => {
        if (!(e instanceof LlmError)) throw e;
      })
      .finally(() => todo.forEach((d) => cache.pending.delete(d)));
    todo.forEach((d) => cache.pending.set(d, job));
  }
  await Promise.all(domains.map((d) => cache.pending.get(d)).filter(Boolean));
  return new Map(domains.filter((d) => cache.map.has(d)).map((d) => [d, cache.map.get(d)!]));
}

/** Upgrade citations the rule tiers left as "Other". Leaves the response unchanged if the LLM is off or fails. */
export async function enrichResponse(response: Response): Promise<Response> {
  const unknown = response.citations.filter((c) => c.sourceType === "Other" && c.method === "llm");
  if (!unknown.length) return response;
  const found = await classifyUnknown(unknown.map((c) => c.domain));
  return {
    ...response,
    citations: response.citations.map((c) => {
      const hit = c.sourceType === "Other" ? found.get(c.domain) : undefined;
      return hit ? { ...c, sourceType: hit.sourceType, confidence: hit.confidence, pageType: pageTypeFor(hit.sourceType, c.title) } : c;
    }),
  };
}
