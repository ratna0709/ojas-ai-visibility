/**
 * Citation Intelligence Service (resumable state machine):
 *  1. Crawl accessible citation URLs (ChatGPT, Gemini, Perplexity, etc.) via shared crawler.
 *  2. Lightweight extraction across all pages + representative deep Gemini analysis.
 *  3. Complete LLM answer analysis across platforms.
 *  4. Multi-page crawl of client's own website.
 *  5. Combine patterns & compare against client website -> evidence-backed recommendations.
 */
import { passages } from "@/domain/analysis/answer-analysis";
import { pageFeatures } from "@/domain/analysis/page-features";
import { domainOf, pageTypeFor, classifyDomain } from "@/domain/classification/classify";
import type {
  AnswerAnalysisRecord,
  CitationIntelligenceReport,
  CitationPageRecord,
  CitationRecommendation,
  CombinedPattern,
  DeepPageAnalysis,
} from "@/domain/citation-intelligence/types";
import type { ExtractedPage } from "@/domain/crawler/types";
import type { Platform, Response, Run } from "@/domain/types";
import { config } from "@/server/config";
import { createCrawlJob, stepCrawlJob } from "@/server/crawler/crawler-service";
import { hashNormalizedUrl } from "@/server/crawler/url-utils";
import { generateStructuredJson } from "@/server/llm/gemini-json";
import { requireRun, store } from "@/server/storage";

const DISCLAIMER =
  "Observed patterns reflect recurring characteristics across cited pages and AI answers in this run. They are correlational evidence—not proof of causation or a guarantee of future AI citations. Never copy competitor content.";

const newLogId = () => `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function emptyReport(run: Run): CitationIntelligenceReport {
  return {
    runId: run.id,
    projectId: run.projectId,
    status: "pending",
    combinedPatterns: [],
    recommendations: [],
    coverage: {
      totalCitations: 0,
      uniqueUrls: 0,
      crawledUrls: 0,
      failedUrls: 0,
      needsJsUrls: 0,
      representativePagesAnalyzed: 0,
      answersAnalyzed: 0,
      clientPagesCrawled: 0,
      failedUrlList: [],
    },
    disclaimer: DISCLAIMER,
    updatedAt: new Date().toISOString(),
  };
}

async function loadPageForCitation(scopeKey: string, urlHash: string): Promise<ExtractedPage | undefined> {
  const scoped = await store.getExtractedPage(scopeKey, urlHash);
  if (scoped) return scoped;
  if (config.crawler.sharedPublicCache) {
    return store.getExtractedPage("public-citation", urlHash);
  }
  return undefined;
}

function selectRepresentatives(pages: CitationPageRecord[], maxReps = 8): Set<string> {
  const counts = new Map<string, number>();
  const platforms = new Map<string, Set<Platform>>();
  for (const p of pages) {
    counts.set(p.urlHash, (counts.get(p.urlHash) ?? 0) + 1);
    const set = platforms.get(p.urlHash) ?? new Set();
    set.add(p.platform);
    platforms.set(p.urlHash, set);
  }

  // Pick top URL per (topic, pageType) group, ranked by cross-platform reach + citation count.
  const byGroup = new Map<string, CitationPageRecord[]>();
  const seenHash = new Set<string>();
  for (const p of pages) {
    if (seenHash.has(p.urlHash)) continue;
    seenHash.add(p.urlHash);
    const gKey = `${p.topic}|${p.pageType}`;
    const list = byGroup.get(gKey) ?? [];
    list.push(p);
    byGroup.set(gKey, list);
  }

  const picked: { urlHash: string; score: number }[] = [];
  for (const group of byGroup.values()) {
    group.sort((a, b) => {
      const sa = (platforms.get(a.urlHash)?.size ?? 1) * 10 + (counts.get(a.urlHash) ?? 1);
      const sb = (platforms.get(b.urlHash)?.size ?? 1) * 10 + (counts.get(b.urlHash) ?? 1);
      return sb - sa;
    });
    picked.push({
      urlHash: group[0].urlHash,
      score: (platforms.get(group[0].urlHash)?.size ?? 1) * 10 + (counts.get(group[0].urlHash) ?? 1),
    });
  }

  picked.sort((a, b) => b.score - a.score);
  return new Set(picked.slice(0, maxReps).map((x) => x.urlHash));
}

function ruleBasedDeepAnalysis(page: ExtractedPage): DeepPageAnalysis {
  const strengths: string[] = [];
  if (page.sections.length >= 3) strengths.push(`Structured with ${page.sections.length} heading sections`);
  if (page.faqs.length > 0) strengths.push(`Includes ${page.faqs.length} FAQ items`);
  if (page.tables.length > 0) strengths.push(`Contains ${page.tables.length} comparison/data table(s)`);
  if (page.lists.length > 0) strengths.push(`Uses ${page.lists.length} structured list(s)`);
  if (page.metadata.wordCount >= 1200) strengths.push(`Comprehensive depth (${page.metadata.wordCount} words)`);

  return {
    summary: page.metadata.description || page.fullText.slice(0, 240),
    primaryTopic: page.topics[0] ?? page.title,
    contentAngle: page.tables.length > 0 ? "Comparison / structured reference" : page.faqs.length > 0 ? "Q&A / explainer" : "Informational guide",
    structuralStrengths: strengths,
    keyClaims: page.sections.slice(0, 3).map((s) => `${s.heading}: ${s.paragraphs[0]?.slice(0, 140) ?? ""}`).filter(Boolean),
    entitiesMentioned: page.entities.slice(0, 10),
    citationSignals: strengths.slice(0, 4),
    analyzedBy: "rules",
  };
}

function analyzeAnswerRules(r: Response, promptText: string): AnswerAnalysisRecord {
  const ps = passages(r.answer);
  const listCount = ps.filter((p) => p.listItem).length;
  const hasTable = /\|.+\|/.test(r.answer);
  const hasHeadings = /^#{1,4}\s+/m.test(r.answer);
  const hasBullets = listCount >= 2;
  const format = hasTable
    ? "comparison"
    : listCount >= ps.length * 0.5 && listCount >= 3
      ? "list"
      : /\bstep\s+\d+\b/i.test(r.answer)
        ? "how-to"
        : hasBullets
          ? "mixed"
          : "prose";

  const comparisons = ps
    .filter((p) => /\b(vs\.?|versus|compared to|better than|cheaper than|unlike|while)\b/i.test(p.text))
    .map((p) => p.text.slice(0, 180))
    .slice(0, 5);
  const explanations = ps
    .filter((p) => /\b(because|means|works by|helps|designed for|best for)\b/i.test(p.text))
    .map((p) => p.text.slice(0, 180))
    .slice(0, 5);

  const patterns: string[] = [];
  if (hasBullets) patterns.push("Bullet/numbered recommendation list");
  if (hasTable) patterns.push("Side-by-side comparison table");
  if (comparisons.length) patterns.push("Direct brand/product comparisons");
  if (explanations.length) patterns.push("Use-case and rationale explanations");
  if (hasHeadings) patterns.push("Sectioned headings");

  return {
    runId: r.id.split("-")[0] ?? "",
    responseId: r.id,
    promptId: r.promptId,
    platform: r.platform,
    structure: {
      format,
      hasHeadings,
      hasBullets,
      hasTable,
      wordCount: r.answer.split(/\s+/).filter(Boolean).length,
    },
    topics: [promptText.slice(0, 80)],
    entities: r.brandsMentioned,
    explanations,
    comparisons,
    patterns,
    analyzedBy: "rules",
    analyzedAt: new Date().toISOString(),
  };
}

function buildCombinedPatterns(
  citationPages: CitationPageRecord[],
  answers: AnswerAnalysisRecord[],
  extractedByHash: Map<string, ExtractedPage>,
): CombinedPattern[] {
  const patterns: CombinedPattern[] = [];
  const totalPages = new Set(citationPages.map((p) => p.urlHash)).size;
  const totalAnswers = answers.length;
  const plats = [...new Set(citationPages.map((p) => p.platform))];

  const withFaq = [...extractedByHash.values()].filter((p) => p.faqs.length > 0);
  if (withFaq.length > 0) {
    patterns.push({
      id: "pat-faq",
      category: "faq",
      title: "Structured FAQ / Q&A blocks on cited pages",
      description: `${withFaq.length} of ${totalPages} crawled citation pages include explicit FAQ sections or FAQPage schema.`,
      citationSupportCount: withFaq.length,
      answerSupportCount: answers.filter((a) => a.explanations.length > 0).length,
      platforms: plats,
      exampleUrls: withFaq.slice(0, 4).map((p) => p.url),
    });
  }

  const withTables = [...extractedByHash.values()].filter((p) => p.tables.length > 0);
  const ansComparisons = answers.filter((a) => a.comparisons.length > 0 || a.structure.hasTable);
  if (withTables.length > 0 || ansComparisons.length > 0) {
    patterns.push({
      id: "pat-comparison",
      category: "comparison",
      title: "Comparison tables and side-by-side evaluations",
      description: `${withTables.length} cited pages feature HTML comparison tables, and ${ansComparisons.length} of ${totalAnswers} AI answers include direct comparisons.`,
      citationSupportCount: withTables.length,
      answerSupportCount: ansComparisons.length,
      platforms: plats,
      exampleUrls: withTables.slice(0, 4).map((p) => p.url),
    });
  }

  const withLists = [...extractedByHash.values()].filter((p) => p.lists.length >= 2);
  const ansLists = answers.filter((a) => a.structure.hasBullets);
  if (withLists.length > 0 || ansLists.length > 0) {
    patterns.push({
      id: "pat-structure",
      category: "structure",
      title: "Scannable lists and clear heading hierarchy",
      description: `${withLists.length} cited pages use structured lists/headings, matching ${ansLists.length} AI answers formatted as lists.`,
      citationSupportCount: withLists.length,
      answerSupportCount: ansLists.length,
      platforms: plats,
      exampleUrls: withLists.slice(0, 4).map((p) => p.url),
    });
  }

  const deepTopics = new Map<string, number>();
  for (const p of citationPages) {
    if (p.topic) deepTopics.set(p.topic, (deepTopics.get(p.topic) ?? 0) + 1);
  }
  const topTopics = [...deepTopics.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (topTopics.length) {
    patterns.push({
      id: "pat-topics",
      category: "topic",
      title: "Recurring citation topics across platforms",
      description: `Top recurring topics: ${topTopics.map(([t, n]) => `${t} (${n})`).join(", ")}.`,
      citationSupportCount: topTopics.reduce((s, [, n]) => s + n, 0),
      answerSupportCount: totalAnswers,
      platforms: plats,
      exampleUrls: citationPages.slice(0, 4).map((p) => p.url),
    });
  }

  return patterns;
}

function buildRuleRecommendations(
  run: Run,
  patterns: CombinedPattern[],
  clientPages: ExtractedPage[],
  answers: AnswerAnalysisRecord[],
  citationPages: CitationPageRecord[],
): CitationRecommendation[] {
  const client = run.setup.brands.find((b) => b.role === "client");
  const clientUrls = clientPages.map((p) => p.url);
  const recs: CitationRecommendation[] = [];
  const toRef = (urls: string[]) =>
    urls.slice(0, 3).map((u) => {
      const match = citationPages.find((cp) => cp.url === u);
      return { url: u, platform: match?.platform, title: match?.domain };
    });
  const fallbackRefs = toRef([...new Set(citationPages.map((c) => c.url))]);

  const clientHasFaqs = clientPages.some((p) => p.faqs.length > 0);
  const faqPat = patterns.find((p) => p.category === "faq");
  if (faqPat && !clientHasFaqs) {
    recs.push({
      id: "rec-faq",
      priority: "High",
      action: "add",
      title: "Add structured FAQ sections with FAQPage schema to key pages",
      rationale: `${faqPat.citationSupportCount} crawled citation pages include explicit Q&A blocks, whereas none of the ${clientPages.length} crawled ${client?.domain ?? "client"} pages expose structured FAQs.`,
      evidence: [faqPat.description],
      referenceUrls: faqPat.exampleUrls.length ? toRef(faqPat.exampleUrls) : fallbackRefs,
      affectedClientUrls: clientUrls.slice(0, 5),
      missingElements: ["FAQ section", "FAQPage JSON-LD schema"],
      targetTopics: run.setup.keywords,
    });
  }

  const clientHasTables = clientPages.some((p) => p.tables.length > 0);
  const compPat = patterns.find((p) => p.category === "comparison");
  if (compPat && !clientHasTables) {
    recs.push({
      id: "rec-comparison",
      priority: "High",
      action: "create",
      title: "Publish transparent comparison tables and use-case breakdowns",
      rationale: `${compPat.answerSupportCount} AI answers and ${compPat.citationSupportCount} cited pages present structured comparisons; crawled client pages lack HTML comparison tables.`,
      evidence: [compPat.description],
      referenceUrls: compPat.exampleUrls.length ? toRef(compPat.exampleUrls) : fallbackRefs,
      affectedClientUrls: clientUrls.slice(0, 5),
      missingElements: ["HTML comparison table", "Use-case criteria"],
      targetTopics: run.setup.keywords,
    });
  }

  const clientTextLower = clientPages.map((p) => p.fullText.toLowerCase()).join(" ");
  const missingTopics = new Set<string>();
  for (const a of answers) {
    for (const t of a.topics) {
      const words = t.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
      if (words.length && !words.some((w) => clientTextLower.includes(w))) {
        missingTopics.add(t);
      }
    }
  }
  if (missingTopics.size > 0) {
    const topicPat = patterns.find((p) => p.category === "topic");
    recs.push({
      id: "rec-topics",
      priority: "Medium",
      action: "create",
      title: "Cover missing customer questions and topic angles on your site",
      rationale: `${missingTopics.size} prompt/answer topics had weak or missing coverage across ${clientPages.length} crawled client pages.`,
      evidence: [`Uncovered topics: ${[...missingTopics].slice(0, 5).join("; ")}`],
      referenceUrls: topicPat?.exampleUrls.length ? toRef(topicPat.exampleUrls) : fallbackRefs,
      affectedClientUrls: clientUrls.slice(0, 3),
      missingElements: ["Dedicated topic landing pages or guides"],
      targetTopics: [...missingTopics].slice(0, 8),
    });
  }

  if (clientPages.length === 0 && client?.domain) {
    recs.push({
      id: "rec-crawl-client",
      priority: "High",
      action: "improve",
      title: `Verify crawlability of ${client.domain}`,
      rationale: "No readable client pages were extracted during the site crawl (check robots.txt, blocking, or JS-only rendering).",
      evidence: ["0 client pages extracted"],
      referenceUrls: fallbackRefs,
      affectedClientUrls: [`https://${client.domain}`],
      missingElements: ["Server-rendered HTML / crawler accessibility"],
      targetTopics: run.setup.keywords,
    });
  }

  return recs;
}

export async function startCitationIntelligence(runId: string): Promise<CitationIntelligenceReport> {
  const run = await requireRun(runId);
  const existing = await store.getCitationIntelligence(runId);
  if (existing && existing.status !== "failed" && existing.status !== "complete") {
    return existing;
  }

  const responses = await store.listResponses(runId);
  const allCitations = responses.flatMap((r) => r.citations);
  const uniqueUrls = [...new Set(allCitations.map((c) => c.url).filter((u) => /^https?:\/\//i.test(u)))];

  const report = emptyReport(run);
  report.coverage.totalCitations = allCitations.length;
  report.coverage.uniqueUrls = uniqueUrls.length;

  const scopeKey = run.projectId ?? run.id;
  if (uniqueUrls.length > 0) {
    const crawlJob = await createCrawlJob({
      scope: "citations",
      projectId: run.projectId,
      runId: run.id,
      config: {
        seeds: uniqueUrls.slice(0, 80),
        maxPages: Math.min(80, uniqueUrls.length),
        maxDepth: 0,
        respectRobots: true,
        rateLimitMs: config.crawler.rateLimitMs,
        useBrowserWhenAvailable: true,
        cacheScopeKey: scopeKey,
        isPublicCitation: true,
      },
    });
    report.citationCrawlJobId = crawlJob.id;
    report.status = "crawling_citations";
  } else {
    report.status = "analyzing_answers";
  }

  await store.saveCitationIntelligence(report);
  await store.appendJobLog({
    id: newLogId(),
    projectId: run.projectId,
    runId: run.id,
    jobType: "citation-intelligence",
    refId: run.id,
    level: "info",
    message: `Started Citation Intelligence (${uniqueUrls.length} unique citation URLs)`,
    createdAt: new Date().toISOString(),
  });
  return report;
}

export async function stepCitationIntelligence(runId: string, opts?: { budgetMs?: number }): Promise<CitationIntelligenceReport> {
  const run = await requireRun(runId);
  const report = (await store.getCitationIntelligence(runId)) ?? (await startCitationIntelligence(runId));
  if (report.status === "complete" || report.status === "failed") return report;

  const scopeKey = run.projectId ?? run.id;
  const responses = await store.listResponses(runId);
  const promptMap = new Map(run.prompts.map((p) => [p.id, p]));

  try {
    // Stage 1: Crawl citation URLs in bounded batches
    if (report.status === "crawling_citations" && report.citationCrawlJobId) {
      const job = await stepCrawlJob(report.citationCrawlJobId, { batchSize: 6, budgetMs: opts?.budgetMs ?? 20_000 });
      const urls = await store.listCrawlUrls(job.id);
      report.coverage.crawledUrls = job.progress.completed;
      report.coverage.failedUrls = job.progress.failed;
      report.coverage.needsJsUrls = job.progress.needsJsCount;
      report.coverage.failedUrlList = urls
        .filter((u) => u.status === "failed" || u.status === "skipped")
        .slice(0, 50)
        .map((u) => ({ url: u.url, error: u.error ?? u.status }));

      if (job.status === "complete" || job.status === "failed") {
        // Build CitationPageRecord[] across all responses
        const records: CitationPageRecord[] = [];
        for (const r of responses) {
          const prompt = promptMap.get(r.promptId);
          for (const c of r.citations) {
            const { normalized, urlHash } = hashNormalizedUrl(c.url);
            const extracted = await loadPageForCitation(scopeKey, urlHash);
            const cls = classifyDomain(c.domain, run.setup.brands);
            records.push({
              runId: run.id,
              responseId: r.id,
              promptId: r.promptId,
              platform: r.platform,
              scopeKey,
              urlHash,
              url: c.url,
              normalizedUrl: normalized,
              domain: c.domain,
              position: c.position,
              sourceType: c.sourceType ?? cls.sourceType,
              pageType: c.pageType ?? pageTypeFor(cls.sourceType, extracted?.title ?? c.title),
              topic: extracted?.topics[0] ?? prompt?.topic ?? prompt?.keyword ?? "General",
              isRepresentative: false,
              features: extracted ? pageFeatures({ html: extracted.markdown, text: extracted.fullText, title: extracted.title }, run.setup.brands) : c.features ?? [],
            });
          }
        }
        const reps = selectRepresentatives(records, 8);
        for (const rec of records) rec.isRepresentative = reps.has(rec.urlHash);
        await store.putCitationPages(runId, records);
        report.status = "analyzing_pages";
      }
      report.updatedAt = new Date().toISOString();
      return await store.saveCitationIntelligence(report);
    }

    // Stage 2: Deep analysis on representative citation pages
    if (report.status === "analyzing_pages") {
      const records = await store.listCitationPages(runId);
      const repHashes = [...new Set(records.filter((r) => r.isRepresentative && !r.deepAnalysis).map((r) => r.urlHash))];
      const deepByHash = new Map<string, DeepPageAnalysis>();

      for (const hash of repHashes.slice(0, 6)) {
        const page = await loadPageForCitation(scopeKey, hash);
        if (!page) continue;
        const ai = await generateStructuredJson<Omit<DeepPageAnalysis, "analyzedBy">>(
          `Analyze this cited webpage for AI visibility research (do NOT copy text verbatim; summarize structure and topics).
Title: ${page.title}
URL: ${page.url}
Headings: ${page.sections.map((s) => s.heading).join(" | ").slice(0, 500)}
FAQs: ${page.faqs.length}, Tables: ${page.tables.length}
Excerpt: ${page.fullText.slice(0, 3500)}

Return JSON: {"summary": string, "primaryTopic": string, "contentAngle": string, "structuralStrengths": string[], "keyClaims": string[], "entitiesMentioned": string[], "citationSignals": string[]}`,
        );
        deepByHash.set(hash, ai.ok ? { ...ai.data, analyzedBy: "gemini" } : ruleBasedDeepAnalysis(page));
      }

      if (deepByHash.size > 0) {
        const updated = records.map((r) => (deepByHash.has(r.urlHash) ? { ...r, deepAnalysis: deepByHash.get(r.urlHash) } : r));
        await store.putCitationPages(runId, updated);
      }

      const remainingReps = repHashes.length - Math.min(6, repHashes.length);
      report.coverage.representativePagesAnalyzed = new Set(records.filter((r) => r.isRepresentative && (r.deepAnalysis || deepByHash.has(r.urlHash))).map((r) => r.urlHash)).size;
      if (remainingReps <= 0) report.status = "analyzing_answers";
      report.updatedAt = new Date().toISOString();
      return await store.saveCitationIntelligence(report);
    }

    // Stage 3: Complete LLM Answer Analysis
    if (report.status === "analyzing_answers") {
      const existing = await store.listAnswerAnalyses(runId);
      const doneIds = new Set(existing.map((a) => a.responseId));
      const todo = responses.filter((r) => r.answer && !doneIds.has(r.id));
      const batch: AnswerAnalysisRecord[] = [];

      for (const r of todo.slice(0, 20)) {
        const prompt = promptMap.get(r.promptId)?.text ?? "";
        const base = analyzeAnswerRules(r, prompt);
        base.runId = runId;
        // Optionally enrich first few answers with Gemini if available
        if (batch.length < 4 && r.answer.length > 150) {
          const ai = await generateStructuredJson<{
            topics: string[];
            entities: string[];
            explanations: string[];
            comparisons: string[];
            patterns: string[];
          }>(
            `Analyze this AI answer from ${r.platform} for the prompt "${prompt}".
Answer: ${r.answer.slice(0, 3000)}
Return JSON: {"topics": string[], "entities": string[], "explanations": string[], "comparisons": string[], "patterns": string[]}`,
          );
          if (ai.ok) {
            base.topics = ai.data.topics?.length ? ai.data.topics : base.topics;
            base.entities = ai.data.entities?.length ? ai.data.entities : base.entities;
            base.explanations = ai.data.explanations?.length ? ai.data.explanations : base.explanations;
            base.comparisons = ai.data.comparisons?.length ? ai.data.comparisons : base.comparisons;
            base.patterns = ai.data.patterns?.length ? ai.data.patterns : base.patterns;
            base.analyzedBy = "gemini";
          }
        }
        batch.push(base);
      }

      if (batch.length) await store.putAnswerAnalyses(runId, batch);
      report.coverage.answersAnalyzed = existing.length + batch.length;
      if (todo.length <= 20) report.status = "crawling_client";
      report.updatedAt = new Date().toISOString();
      return await store.saveCitationIntelligence(report);
    }

    // Stage 4: Crawl client website
    if (report.status === "crawling_client") {
      const client = run.setup.brands.find((b) => b.role === "client");
      if (!client?.domain) {
        report.status = "synthesizing";
        report.updatedAt = new Date().toISOString();
        return await store.saveCitationIntelligence(report);
      }

      if (!report.clientCrawlJobId) {
        const domain = domainOf(client.domain);
        const job = await createCrawlJob({
          scope: "site",
          projectId: run.projectId,
          runId: run.id,
          config: {
            seeds: [`https://${domain}`],
            allowedDomains: [domain],
            maxPages: Math.min(15, config.crawler.maxSitePages),
            maxDepth: 2,
            respectRobots: true,
            rateLimitMs: config.crawler.rateLimitMs,
            useBrowserWhenAvailable: true,
            cacheScopeKey: scopeKey,
            isPublicCitation: false,
          },
        });
        report.clientCrawlJobId = job.id;
      }

      const job = await stepCrawlJob(report.clientCrawlJobId, { batchSize: 5, budgetMs: opts?.budgetMs ?? 20_000 });
      report.coverage.clientPagesCrawled = job.progress.completed;
      if (job.status === "complete" || job.status === "failed") {
        report.status = "synthesizing";
      }
      report.updatedAt = new Date().toISOString();
      return await store.saveCitationIntelligence(report);
    }

    // Stage 5: Combine patterns, compare with client site, generate recommendations
    if (report.status === "synthesizing") {
      const citationPages = await store.listCitationPages(runId);
      const answers = await store.listAnswerAnalyses(runId);
      const extractedByHash = new Map<string, ExtractedPage>();
      for (const cp of citationPages) {
        if (!extractedByHash.has(cp.urlHash)) {
          const p = await loadPageForCitation(scopeKey, cp.urlHash);
          if (p) extractedByHash.set(cp.urlHash, p);
        }
      }
      const client = run.setup.brands.find((b) => b.role === "client");
      const clientDomain = client?.domain ? domainOf(client.domain) : undefined;
      const clientPages = clientDomain ? await store.listExtractedPages(scopeKey, clientDomain) : [];

      const combinedPatterns = buildCombinedPatterns(citationPages, answers, extractedByHash);
      let recommendations = buildRuleRecommendations(run, combinedPatterns, clientPages, answers, citationPages);

      if (combinedPatterns.length > 0) {
        const aiRecs = await generateStructuredJson<{ recommendations: CitationRecommendation[] }>(
          `You are an AI visibility strategist. Compare these observed citation & answer patterns with the client's crawled pages.
Never claim a pattern guarantees citation, and never copy competitor content.
For each recommendation, include at least one referenceUrl from the provided Patterns.exampleUrls showing where the pattern was observed.
Patterns: ${JSON.stringify(combinedPatterns.slice(0, 6))}
Client pages (${clientPages.length}): ${JSON.stringify(clientPages.slice(0, 8).map((p) => ({ url: p.url, title: p.title, topics: p.topics, faqs: p.faqs.length, tables: p.tables.length, words: p.metadata.wordCount })))}
Return JSON: {"recommendations": [{"id": string, "priority": "High"|"Medium"|"Low", "action": "add"|"improve"|"restructure"|"create", "title": string, "rationale": string, "evidence": string[], "referenceUrls": [{"url": string, "title": string}], "affectedClientUrls": string[], "missingElements": string[], "targetTopics": string[]}]}`,
        );
        if (aiRecs.ok && Array.isArray(aiRecs.data.recommendations) && aiRecs.data.recommendations.length > 0) {
          const fallbackRefs = combinedPatterns.flatMap((p) => p.exampleUrls).slice(0, 2).map((u) => {
            const match = citationPages.find((cp) => cp.url === u);
            return { url: u, platform: match?.platform, title: match?.domain };
          });
          recommendations = aiRecs.data.recommendations.slice(0, 10).map((r) => ({
            ...r,
            referenceUrls: r.referenceUrls?.length ? r.referenceUrls : fallbackRefs,
          }));
        }
      }

      report.combinedPatterns = combinedPatterns;
      report.recommendations = recommendations;
      report.status = "complete";
      report.updatedAt = new Date().toISOString();
      await store.appendJobLog({
        id: newLogId(),
        projectId: run.projectId,
        runId: run.id,
        jobType: "citation-intelligence",
        refId: run.id,
        level: "info",
        message: `Completed Citation Intelligence (${combinedPatterns.length} patterns, ${recommendations.length} recommendations)`,
        createdAt: report.updatedAt,
      });
      return await store.saveCitationIntelligence(report);
    }
  } catch (e) {
    report.status = "failed";
    report.error = e instanceof Error ? e.message : String(e);
    report.updatedAt = new Date().toISOString();
    await store.saveCitationIntelligence(report);
    await store.appendJobLog({
      id: newLogId(),
      projectId: run.projectId,
      runId: run.id,
      jobType: "citation-intelligence",
      refId: run.id,
      level: "error",
      message: `Citation Intelligence failed: ${report.error}`,
      createdAt: report.updatedAt,
    });
  }

  return report;
}

