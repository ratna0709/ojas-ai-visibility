/**
 * Prompt Research Service: 8-step ordered workflow + modular source adapters.
 *  1. Website Crawl
 *  2. Category Extraction
 *  3. Seed Keywords
 *  4. Sales Team Data (CSV/Excel/notes)
 *  5. Review Gate
 *  6. Website Search Bar Data
 *  7. Aggregator Website Data (modular, approved sources only)
 *  8. Community Discussion (Reddit OAuth or permitted Tavily discovery)
 */
import ExcelJS from "exceljs";
import { domainOf } from "@/domain/classification/classify";
import type {
  PromptResearchItem,
  PromptResearchSession,
  PromptResearchSourceStatus,
  PromptResearchStepKey,
  SourceAvailability,
} from "@/domain/prompt-research/types";
import { PROMPT_RESEARCH_STEPS } from "@/domain/prompt-research/types";
import { classifyIntent } from "@/domain/prompts/engine";
import { config } from "@/server/config";
import { createCrawlJob, stepCrawlJob } from "@/server/crawler/crawler-service";
import { discoverWeb } from "@/server/discovery/web-search";
import { generateStructuredJson } from "@/server/llm/gemini-json";
import { store } from "@/server/storage";

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function checkSourceAvailability(key: PromptResearchStepKey): { availability: SourceAvailability; note: string } {
  switch (key) {
    case "website_crawl":
    case "category_extraction":
    case "seed_keywords":
    case "sales_data":
    case "review":
      return { availability: "available", note: "Ready (built-in)" };
    case "site_search":
      return { availability: "available", note: "Probes public search/suggest endpoints or accepts Search Console CSV" };
    case "aggregator_data": {
      const hasAmazon = !!process.env.AMAZON_PA_ACCESS_KEY;
      const hasFlipkart = !!process.env.FLIPKART_AFFILIATE_TOKEN;
      if (hasAmazon || hasFlipkart) return { availability: "available", note: "Approved affiliate API configured" };
      return {
        availability: "needs_approval",
        note: "Configuration / Approval Required: Amazon PA-API & Flipkart Affiliate API credentials are not configured. Never scraped without approval.",
      };
    }
    case "community_discussion": {
      if (process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET) {
        return { availability: "available", note: "Reddit official OAuth API configured" };
      }
      if (process.env.TAVILY_API_KEY) {
        return { availability: "available", note: "Using permitted Tavily web discovery (site:reddit.com)" };
      }
      return {
        availability: "needs_credentials",
        note: "Unavailable: Configure REDDIT_CLIENT_ID/SECRET or TAVILY_API_KEY for community discovery.",
      };
    }
  }
}

export async function createPromptResearchSession(opts: {
  name: string;
  clientDomain: string;
  market?: string;
  projectId?: string;
  maxCrawlPages?: number;
}): Promise<PromptResearchSession> {
  const now = new Date().toISOString();
  const domain = domainOf(opts.clientDomain);
  const session: PromptResearchSession = {
    id: newId("pr"),
    projectId: opts.projectId,
    name: opts.name.trim() || domain,
    clientDomain: domain,
    market: opts.market ?? "India-EN",
    currentStep: 1,
    status: "in_progress",
    config: {
      maxCrawlPages: Math.min(opts.maxCrawlPages ?? config.crawler.maxSitePages, 50),
      enableTavily: !!process.env.TAVILY_API_KEY,
    },
    createdAt: now,
    updatedAt: now,
  };

  await store.savePromptResearchSession(session);
  for (const s of PROMPT_RESEARCH_STEPS) {
    const avail = checkSourceAvailability(s.key);
    await store.putPromptResearchSource({
      sessionId: session.id,
      stepNumber: s.step,
      sourceKey: s.key,
      availability: avail.availability,
      status: "pending",
      availabilityNote: avail.note,
      stats: { itemsCollected: 0 },
      updatedAt: now,
    });
  }
  return session;
}

export async function runPromptResearchStep(sessionId: string, stepNumber: number): Promise<{ session: PromptResearchSession; source: PromptResearchSourceStatus }> {
  const session = await store.getPromptResearchSession(sessionId);
  if (!session) throw new Error("Prompt research session not found");

  const stepDef = PROMPT_RESEARCH_STEPS.find((s) => s.step === stepNumber);
  if (!stepDef) throw new Error(`Invalid step ${stepNumber}`);

  const now = new Date().toISOString();
  const scopeKey = session.projectId ?? session.id;
  const avail = checkSourceAvailability(stepDef.key);

  if (avail.availability !== "available") {
    const source: PromptResearchSourceStatus = {
      sessionId,
      stepNumber,
      sourceKey: stepDef.key,
      availability: avail.availability,
      status: "skipped",
      availabilityNote: avail.note,
      stats: { itemsCollected: 0 },
      updatedAt: now,
    };
    await store.putPromptResearchSource(source);
    session.currentStep = Math.max(session.currentStep, Math.min(8, stepNumber + 1));
    session.updatedAt = now;
    await store.savePromptResearchSession(session);
    return { session, source };
  }

  let itemsCollected = 0;
  let pagesCrawled = 0;
  let failedUrls = 0;
  let apiCallsUsed = 0;

  if (stepDef.key === "website_crawl") {
    let job = session.crawlJobId ? await store.getCrawlJob(session.crawlJobId) : undefined;
    if (!job) {
      job = await createCrawlJob({
        scope: "site",
        projectId: session.projectId,
        config: {
          seeds: [`https://${session.clientDomain}`],
          allowedDomains: [session.clientDomain],
          maxPages: session.config.maxCrawlPages,
          maxDepth: 2,
          respectRobots: true,
          rateLimitMs: config.crawler.rateLimitMs,
          useBrowserWhenAvailable: true,
          cacheScopeKey: scopeKey,
          isPublicCitation: false,
        },
      });
      session.crawlJobId = job.id;
    }
    if (job.status !== "complete" && job.status !== "failed") {
      job = await stepCrawlJob(job.id, { batchSize: 8, budgetMs: 25_000 });
    }
    pagesCrawled = job.progress.completed;
    failedUrls = job.progress.failed;
    itemsCollected = pagesCrawled;
    const status = job.status === "complete" ? "complete" : "partial";
    const source: PromptResearchSourceStatus = {
      sessionId,
      stepNumber,
      sourceKey: stepDef.key,
      availability: avail.availability,
      status,
      availabilityNote: avail.note,
      stats: { itemsCollected, pagesCrawled, failedUrls },
      updatedAt: now,
    };
    await store.putPromptResearchSource(source);
    if (status === "complete") session.currentStep = Math.max(session.currentStep, 2);
    session.updatedAt = now;
    await store.savePromptResearchSession(session);
    return { session, source };
  }

  if (stepDef.key === "category_extraction") {
    const pages = await store.listExtractedPages(scopeKey, session.clientDomain);
    const categories = new Map<string, { category: string; subcategory?: string; url: string }>();

    if (pages.length > 0) {
      const ai = await generateStructuredJson<{ categories: { category: string; subcategory?: string }[] }>(
        `Extract business categories, products, services, and subcategories from these crawled pages of ${session.clientDomain}.
Pages: ${JSON.stringify(pages.slice(0, 12).map((p) => ({ url: p.url, title: p.title, headings: p.sections.map((s) => s.heading).slice(0, 6), excerpt: p.fullText.slice(0, 400) })))}
Return JSON: {"categories": [{"category": string, "subcategory": string}]}`,
      );
      if (ai.ok && Array.isArray(ai.data.categories)) {
        apiCallsUsed++;
        for (const c of ai.data.categories) {
          if (!c.category) continue;
          const key = `${c.category.toLowerCase()}|${(c.subcategory ?? "").toLowerCase()}`;
          categories.set(key, { category: c.category, subcategory: c.subcategory, url: pages[0].url });
        }
      }
    }

    if (categories.size === 0) {
      for (const p of pages) {
        for (const t of p.topics.slice(0, 3)) {
          const key = t.toLowerCase();
          if (!categories.has(key)) categories.set(key, { category: t, url: p.url });
        }
      }
    }

    const items: PromptResearchItem[] = [...categories.values()].map((c) => ({
      id: newId("cat"),
      sessionId,
      kind: "category",
      selected: true,
      data: {
        text: c.subcategory ? `${c.category} — ${c.subcategory}` : c.category,
        category: c.category,
        subcategory: c.subcategory,
        source: "Website Crawl",
        url: c.url,
      },
    }));
    await store.replacePromptResearchItemsByKind(sessionId, "category", items);
    itemsCollected = items.length;
  }

  if (stepDef.key === "seed_keywords") {
    const cats = await store.listPromptResearchItems(sessionId, "category");
    const catLabels = cats.filter((c) => c.selected).map((c) => c.data.text).slice(0, 15);
    const seeds = new Map<string, { text: string; category?: string }>();

    const ai = await generateStructuredJson<{ keywords: { keyword: string; category?: string }[] }>(
      `Generate 15-25 high-intent seed keywords for ${session.clientDomain} (market: ${session.market}) covering these categories: ${catLabels.join(", ") || session.name}.
Return JSON: {"keywords": [{"keyword": string, "category": string}]}`,
    );
    if (ai.ok && Array.isArray(ai.data.keywords)) {
      apiCallsUsed++;
      for (const k of ai.data.keywords) {
        if (k.keyword?.trim()) seeds.set(k.keyword.trim().toLowerCase(), { text: k.keyword.trim(), category: k.category });
      }
    } else {
      for (const c of cats.slice(0, 10)) {
        seeds.set(c.data.text.toLowerCase(), { text: c.data.text, category: c.data.category });
      }
    }

    const items: PromptResearchItem[] = [...seeds.values()].map((s) => ({
      id: newId("kw"),
      sessionId,
      kind: "seed_keyword",
      selected: true,
      data: { text: s.text, category: s.category, source: "Seed Generator" },
    }));
    await store.replacePromptResearchItemsByKind(sessionId, "seed_keyword", items);
    itemsCollected = items.length;
  }

  if (stepDef.key === "sales_data" || stepDef.key === "review") {
    const existing = await store.listPromptResearchItems(sessionId, stepDef.key === "sales_data" ? "sales_note" : undefined);
    itemsCollected = existing.length;
  }

  if (stepDef.key === "site_search") {
    const seeds = (await store.listPromptResearchItems(sessionId, "seed_keyword")).filter((s) => s.selected).slice(0, 3);
    const found: PromptResearchItem[] = [];
    for (const s of seeds) {
      const res = await discoverWeb(`site:${session.clientDomain} ${s.data.text}`, 3);
      if (res.ok) {
        apiCallsUsed++;
        for (const r of res.results) {
          found.push({
            id: newId("srch"),
            sessionId,
            kind: "search_query",
            selected: true,
            data: { text: r.title, category: s.data.category, source: "Site Search Discovery", url: r.url, notes: r.snippet.slice(0, 200) },
          });
        }
      }
    }
    if (found.length) await store.putPromptResearchItems(sessionId, found);
    itemsCollected = found.length;
  }

  if (stepDef.key === "community_discussion") {
    const seeds = (await store.listPromptResearchItems(sessionId, "seed_keyword")).filter((s) => s.selected).slice(0, 4);
    const found: PromptResearchItem[] = [];
    for (const s of seeds) {
      const res = await discoverWeb(`site:reddit.com ${s.data.text}`, 4);
      if (res.ok) {
        apiCallsUsed++;
        for (const r of res.results) {
          found.push({
            id: newId("comm"),
            sessionId,
            kind: "community",
            selected: true,
            data: { text: r.title, category: s.data.category, source: "Reddit (Tavily Discovery)", url: r.url, notes: r.snippet.slice(0, 240) },
          });
        }
      }
    }
    if (found.length) await store.putPromptResearchItems(sessionId, found);
    itemsCollected = found.length;
  }

  const source: PromptResearchSourceStatus = {
    sessionId,
    stepNumber,
    sourceKey: stepDef.key,
    availability: avail.availability,
    status: "complete",
    availabilityNote: avail.note,
    stats: { itemsCollected, pagesCrawled, failedUrls, apiCallsUsed },
    updatedAt: now,
  };
  await store.putPromptResearchSource(source);
  session.currentStep = Math.max(session.currentStep, Math.min(8, stepNumber + 1));
  if (stepNumber === 8) session.status = "review_ready";
  session.updatedAt = now;
  await store.savePromptResearchSession(session);
  return { session, source };
}

export async function importSalesFileOrText(sessionId: string, opts: { buffer?: Buffer; filename?: string; text?: string }): Promise<PromptResearchItem[]> {
  const rows: { text: string; category?: string; notes?: string }[] = [];

  if (opts.buffer && opts.filename) {
    const lower = opts.filename.toLowerCase();
    if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
      const content = opts.buffer.toString("utf8");
      for (const line of content.split(/\r?\n/)) {
        const clean = line.replace(/^["']|["']$/g, "").trim();
        if (clean.length >= 5 && !/^(question|query|note|faq|objection)$/i.test(clean)) {
          rows.push({ text: clean.split(",")[0].trim() || clean });
        }
      }
    } else {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(opts.buffer as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      ws?.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const c1 = String(row.getCell(1).value ?? "").trim();
        const c2 = String(row.getCell(2).value ?? "").trim();
        if (c1.length >= 5) rows.push({ text: c1, category: c2 || undefined });
      });
    }
  } else if (opts.text) {
    for (const line of opts.text.split(/\r?\n/)) {
      const clean = line.trim();
      if (clean.length >= 5) rows.push({ text: clean });
    }
  }

  const items: PromptResearchItem[] = rows.slice(0, 200).map((r) => ({
    id: newId("sales"),
    sessionId,
    kind: "sales_note",
    selected: true,
    data: { text: r.text, category: r.category, source: "Sales Team Data", notes: r.notes },
  }));

  if (items.length) await store.putPromptResearchItems(sessionId, items);
  return items;
}

export async function generatePromptsFromResearch(sessionId: string): Promise<PromptResearchItem[]> {
  const session = await store.getPromptResearchSession(sessionId);
  if (!session) throw new Error("Session not found");

  const all = await store.listPromptResearchItems(sessionId);
  const selected = all.filter((i) => i.selected && i.kind !== "generated_prompt");

  // Normalize & deduplicate
  const dedup = new Map<string, PromptResearchItem>();
  for (const item of selected) {
    const norm = item.data.text.toLowerCase().replace(/\s+/g, " ").trim();
    if (norm.length < 3) continue;
    if (!dedup.has(norm)) dedup.set(norm, item);
  }
  const dataset = [...dedup.values()];

  let generated: { text: string; intent: ReturnType<typeof classifyIntent>; category?: string; source: string; url?: string }[] = [];

  const ai = await generateStructuredJson<{ prompts: { text: string; intent?: string; category?: string; source?: string; url?: string }[] }>(
    `Generate 20-30 natural, non-branded AI search prompts (like questions real buyers ask ChatGPT, Gemini, or Perplexity) for ${session.clientDomain} (${session.market}).
Vary sentence structures, phrasing styles, and angles so the set does not follow one repetitive pattern.
For each prompt, carry forward a matching reference url from the Research dataset when available.
Research dataset:
${JSON.stringify(dataset.slice(0, 40).map((d) => ({ kind: d.kind, text: d.data.text, category: d.data.category, source: d.data.source, url: d.data.url })))}
Return JSON: {"prompts": [{"text": string, "intent": "Informational"|"Comparative"|"Instructional"|"Commercial"|"Transactional", "category": string, "source": string, "url": string}]}`,
    { temperature: 0.8 },
  );

  const fallbackUrl = dataset.find((d) => d.data.url)?.data.url ?? `https://${session.clientDomain}`;

  if (ai.ok && Array.isArray(ai.data.prompts) && ai.data.prompts.length > 0) {
    generated = ai.data.prompts
      .filter((p) => p.text?.trim())
      .map((p) => ({
        text: p.text.trim(),
        intent: classifyIntent(p.text.trim()),
        category: p.category,
        source: p.source ?? "Prompt Research (AI)",
        url: p.url || fallbackUrl,
      }));
  } else {
    generated = dataset
      .filter((d) => d.kind === "seed_keyword" || d.kind === "sales_note" || d.kind === "community")
      .slice(0, 25)
      .map((d) => {
        const text = d.data.text.endsWith("?") ? d.data.text : `What is the best ${d.data.text} in ${session.market.split("-")[0]}?`;
        return {
          text,
          intent: classifyIntent(text),
          category: d.data.category,
          source: d.data.source,
          url: d.data.url || fallbackUrl,
        };
      });
  }

  const promptItems: PromptResearchItem[] = generated.map((g) => ({
    id: newId("gp"),
    sessionId,
    kind: "generated_prompt",
    selected: true,
    data: {
      text: g.text,
      intent: g.intent,
      category: g.category,
      source: g.source,
      url: g.url,
    },
  }));

  await store.replacePromptResearchItemsByKind(sessionId, "generated_prompt", promptItems);
  session.status = "complete";
  session.updatedAt = new Date().toISOString();
  await store.savePromptResearchSession(session);
  return promptItems;
}

export async function sendApprovedPromptsToProject(sessionId: string, projectId: string): Promise<{ added: number; total: number }> {
  const project = await store.getProject(projectId);
  if (!project) throw new Error("Project not found");

  const items = (await store.listPromptResearchItems(sessionId, "generated_prompt")).filter((i) => i.selected);
  const existing = project.customPrompts ?? [];
  const existingTexts = new Set(existing.map((p) => p.text.toLowerCase().trim()));

  const additions = items
    .filter((i) => !existingTexts.has(i.data.text.toLowerCase().trim()))
    .map((i) => ({
      id: newId("cp"),
      text: i.data.text,
      source: i.data.source,
      topic: i.data.category,
      intent: i.data.intent,
    }));

  const merged = [...existing, ...additions].slice(0, 100);
  await store.saveProject({ ...project, customPrompts: merged });
  return { added: additions.length, total: merged.length };
}

