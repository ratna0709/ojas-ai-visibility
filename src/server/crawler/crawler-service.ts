/**
 * Reusable, chunked, resumable shared crawler service.
 * Supports complete multi-page website crawls ("site") and individual citation URL crawls ("citations").
 */
import { htmlRedirect } from "@/domain/analysis/page-brands";
import { domainOf } from "@/domain/classification/classify";
import type { CrawlJob, CrawlJobConfig, CrawlUrlRecord, ExtractedPage } from "@/domain/crawler/types";
import { config } from "@/server/config";
import { store } from "@/server/storage";
import { crawl4aiConfigured, fetchViaCrawl4Ai } from "./crawl4ai-client";
import { extractPageContent } from "./extractor";
import { CRAWLER_UA, isAllowedByRobots } from "./robots";
import { hashNormalizedUrl, isCrawlablePageUrl, sameDomainOrSubdomain, validatePublicUrl } from "./url-utils";

const TIMEOUT_MS = Number(process.env.CRAWL_TIMEOUT_MS ?? 10_000);
const MAX_BYTES = 2_000_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const hostNextAt = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function throttleHost(host: string, rateLimitMs: number) {
  const now = Date.now();
  const next = hostNextAt.get(host) ?? now;
  if (next > now) await sleep(next - now);
  hostNextAt.set(host, Date.now() + rateLimitMs);
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

async function fetchHtmlNode(rawUrl: string): Promise<{ url: string; status: number; html: string } | { url: string; status: number; error: string }> {
  let url = rawUrl;
  for (let hop = 0; hop < 6; hop++) {
    const u = await validatePublicUrl(url);
    if (!u) return { url, status: 0, error: "Blocked unsafe or private URL" };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(u, {
        redirect: "manual",
        signal: ctl.signal,
        headers: { "user-agent": BROWSER_UA, accept: "text/html,application/xhtml+xml", "accept-language": "en" },
      });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (loc) {
        url = new URL(loc, u).toString();
        continue;
      }
      if (!res.ok) return { url: u.toString(), status: res.status, error: `HTTP ${res.status}` };
      const ct = res.headers.get("content-type") ?? "";
      if (!/html|xhtml/i.test(ct)) return { url: u.toString(), status: res.status, error: `Non-HTML content-type: ${ct.split(";")[0]}` };

      const reader = res.body?.getReader();
      if (!reader) return { url: u.toString(), status: res.status, error: "Empty response body" };
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      reader.cancel().catch(() => {});
      const html = Buffer.concat(chunks).toString("utf8");
      const metaHop = htmlRedirect(html);
      if (metaHop && hop < 5) {
        url = new URL(metaHop, u).toString();
        continue;
      }
      return { url: u.toString(), status: res.status, html };
    } catch (e) {
      return { url, status: 0, error: e instanceof Error ? e.message : String(e) };
    } finally {
      clearTimeout(timer);
    }
  }
  return { url, status: 0, error: "Too many redirects" };
}

async function discoverSitemapUrls(rootUrl: string, limit = 15): Promise<string[]> {
  try {
    const u = await validatePublicUrl(rootUrl);
    if (!u) return [];
    const res = await fetch(`${u.origin}/sitemap.xml`, { signal: AbortSignal.timeout(4000), headers: { "user-agent": CRAWLER_UA } });
    if (!res.ok) return [];
    const xml = (await res.text()).slice(0, 500_000);
    const urls: string[] = [];
    for (const m of xml.matchAll(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi)) {
      if (isCrawlablePageUrl(m[1])) urls.push(m[1]);
      if (urls.length >= limit) break;
    }
    return urls;
  } catch {
    return [];
  }
}

async function resolveCachedPage(scopeKey: string, urlHash: string, isPublicCitation: boolean): Promise<ExtractedPage | undefined> {
  const scoped = await store.getExtractedPage(scopeKey, urlHash);
  if (scoped && Date.now() - Date.parse(scoped.fetchedAt) < CACHE_TTL_MS) return scoped;
  if (isPublicCitation && config.crawler.sharedPublicCache) {
    const pub = await store.getExtractedPage("public-citation", urlHash);
    if (pub && Date.now() - Date.parse(pub.fetchedAt) < CACHE_TTL_MS) return pub;
  }
  return undefined;
}

export async function crawlSingleUrl(
  rawUrl: string,
  opts: { scopeKey: string; isPublicCitation: boolean; respectRobots: boolean; rateLimitMs: number; useBrowserWhenAvailable?: boolean },
): Promise<{ ok: true; page: ExtractedPage; cached: boolean } | { ok: false; error: string; status?: number; needsJs?: boolean }> {
  const pub = await validatePublicUrl(rawUrl);
  if (!pub) return { ok: false, error: "Blocked unsafe or invalid URL" };

  const { urlHash } = hashNormalizedUrl(pub.toString());
  const cached = await resolveCachedPage(opts.scopeKey, urlHash, opts.isPublicCitation);
  if (cached) return { ok: true, page: cached, cached: true };

  if (opts.respectRobots && !(await isAllowedByRobots(pub.toString()))) {
    return { ok: false, error: "Disallowed by robots.txt" };
  }

  await throttleHost(pub.hostname, opts.rateLimitMs);

  let page: ExtractedPage | null = null;
  let lastError = "";
  let lastStatus: number | undefined;

  // Prefer Crawl4AI when configured and requested; otherwise Node first, Crawl4AI fallback on JS shell.
  if (opts.useBrowserWhenAvailable && crawl4aiConfigured()) {
    const c4 = await fetchViaCrawl4Ai(pub.toString());
    if (c4?.success && (c4.html || c4.markdown)) {
      page = extractPageContent({
        html: c4.html ?? `<html><body><pre>${c4.markdown ?? ""}</pre></body></html>`,
        url: c4.url,
        scopeKey: opts.scopeKey,
        isPublicCitation: opts.isPublicCitation,
        extractor: "crawl4ai",
        overrideMarkdown: c4.markdown,
        overrideTitle: c4.title,
      });
    } else if (c4?.error) {
      lastError = c4.error;
    }
  }

  if (!page) {
    const res = await fetchHtmlNode(pub.toString());
    if ("error" in res) {
      return { ok: false, error: res.error, status: res.status };
    }
    lastStatus = res.status;
    page = extractPageContent({
      html: res.html,
      url: res.url,
      scopeKey: opts.scopeKey,
      isPublicCitation: opts.isPublicCitation,
      extractor: "node",
    });

    // If Node detected a JS-only shell and Crawl4AI is available, upgrade via Crawl4AI.
    if (page.needsJs && crawl4aiConfigured()) {
      const c4 = await fetchViaCrawl4Ai(res.url);
      if (c4?.success && (c4.html || c4.markdown)) {
        page = extractPageContent({
          html: c4.html ?? res.html,
          url: c4.url,
          scopeKey: opts.scopeKey,
          isPublicCitation: opts.isPublicCitation,
          extractor: "crawl4ai",
          overrideMarkdown: c4.markdown,
          overrideTitle: c4.title,
        });
      }
    }
  }

  if (!page) return { ok: false, error: lastError || "Extraction failed", status: lastStatus };

  await store.putExtractedPage(page);
  if (opts.isPublicCitation && config.crawler.sharedPublicCache && opts.scopeKey !== "public-citation") {
    await store.putExtractedPage({ ...page, scopeKey: "public-citation" });
  }
  return { ok: true, page, cached: false };
}

export async function createCrawlJob(opts: {
  scope: CrawlJob["scope"];
  projectId?: string;
  runId?: string;
  config: CrawlJobConfig;
}): Promise<CrawlJob> {
  const now = new Date().toISOString();
  const id = newId("crawl");

  const seedSet = new Set<string>(opts.config.seeds);
  if (opts.scope === "site" && opts.config.seeds[0]) {
    const sitemapUrls = await discoverSitemapUrls(opts.config.seeds[0], Math.min(15, opts.config.maxPages));
    for (const u of sitemapUrls) {
      if (!opts.config.allowedDomains?.length || sameDomainOrSubdomain(domainOf(u), opts.config.allowedDomains)) {
        seedSet.add(u);
      }
    }
  }

  const urlRecords: CrawlUrlRecord[] = [];
  const seen = new Set<string>();
  for (const raw of seedSet) {
    if (urlRecords.length >= opts.config.maxPages) break;
    const { normalized, urlHash } = hashNormalizedUrl(raw);
    if (seen.has(urlHash)) continue;
    seen.add(urlHash);
    urlRecords.push({
      jobId: id,
      urlHash,
      url: raw,
      normalizedUrl: normalized,
      depth: 0,
      status: "pending",
      retries: 0,
      needsJs: false,
      updatedAt: now,
    });
  }

  const job: CrawlJob = {
    id,
    projectId: opts.projectId,
    runId: opts.runId,
    scope: opts.scope,
    status: urlRecords.length ? "pending" : "complete",
    config: opts.config,
    progress: {
      totalDiscovered: urlRecords.length,
      completed: 0,
      failed: 0,
      skipped: 0,
      pending: urlRecords.length,
      needsJsCount: 0,
    },
    createdAt: now,
    updatedAt: now,
  };

  await store.saveCrawlJob(job);
  if (urlRecords.length) await store.putCrawlUrls(urlRecords);
  return job;
}

/**
 * Process a bounded batch of pending URLs for a CrawlJob.
 * Designed for resumable execution across serverless ticks or persistent workers.
 */
export async function stepCrawlJob(jobId: string, opts?: { batchSize?: number; budgetMs?: number }): Promise<CrawlJob> {
  const job = await store.getCrawlJob(jobId);
  if (!job) throw new Error(`CrawlJob ${jobId} not found`);
  if (job.status === "complete" || job.status === "failed") return job;

  const batchSize = opts?.batchSize ?? 6;
  const deadline = Date.now() + (opts?.budgetMs ?? 25_000);

  job.status = "running";
  job.updatedAt = new Date().toISOString();
  await store.saveCrawlJob(job);

  const allUrls = await store.listCrawlUrls(jobId);
  const existingHashes = new Set(allUrls.map((u) => u.urlHash));
  const pending = allUrls.filter((u) => u.status === "pending").sort((a, b) => a.depth - b.depth);

  const toUpdate: CrawlUrlRecord[] = [];
  const newlyDiscovered: CrawlUrlRecord[] = [];
  let processed = 0;

  for (const item of pending) {
    if (processed >= batchSize || Date.now() >= deadline) break;
    processed++;
    const now = new Date().toISOString();

    const res = await crawlSingleUrl(item.url, {
      scopeKey: job.config.cacheScopeKey,
      isPublicCitation: !!job.config.isPublicCitation,
      respectRobots: job.config.respectRobots,
      rateLimitMs: job.config.rateLimitMs,
      useBrowserWhenAvailable: job.config.useBrowserWhenAvailable,
    });

    if (res.ok) {
      toUpdate.push({ ...item, status: "done", httpStatus: 200, needsJs: res.page.needsJs, updatedAt: now });

      if (job.scope === "site" && item.depth < job.config.maxDepth) {
        for (const link of res.page.internalLinks) {
          if (existingHashes.size + newlyDiscovered.length >= job.config.maxPages) break;
          if (job.config.allowedDomains?.length && !sameDomainOrSubdomain(domainOf(link), job.config.allowedDomains)) continue;
          const { normalized, urlHash } = hashNormalizedUrl(link);
          if (existingHashes.has(urlHash)) continue;
          existingHashes.add(urlHash);
          newlyDiscovered.push({
            jobId,
            urlHash,
            url: link,
            normalizedUrl: normalized,
            depth: item.depth + 1,
            status: "pending",
            retries: 0,
            needsJs: false,
            discoveredFrom: item.normalizedUrl,
            updatedAt: now,
          });
        }
      }
    } else {
      const transient = res.status === 0 || (res.status !== undefined && res.status >= 500) || res.status === 429;
      if (transient && item.retries < 2) {
        toUpdate.push({ ...item, status: "pending", retries: item.retries + 1, httpStatus: res.status, error: res.error, updatedAt: now });
      } else {
        const skipped = res.error.includes("robots.txt") || res.error.includes("Non-HTML");
        toUpdate.push({ ...item, status: skipped ? "skipped" : "failed", httpStatus: res.status, error: res.error, updatedAt: now });
        await store.appendJobLog({
          id: newId("log"),
          projectId: job.projectId,
          runId: job.runId,
          jobType: "crawl",
          refId: jobId,
          level: skipped ? "warn" : "error",
          message: `${item.url}: ${res.error}`,
          createdAt: now,
        });
      }
    }
  }

  if (toUpdate.length || newlyDiscovered.length) {
    await store.putCrawlUrls([...toUpdate, ...newlyDiscovered]);
  }

  const finalUrls = await store.listCrawlUrls(jobId);
  const completed = finalUrls.filter((u) => u.status === "done").length;
  const failed = finalUrls.filter((u) => u.status === "failed").length;
  const skipped = finalUrls.filter((u) => u.status === "skipped").length;
  const remPending = finalUrls.filter((u) => u.status === "pending").length;
  const needsJsCount = finalUrls.filter((u) => u.needsJs).length;

  job.progress = {
    totalDiscovered: finalUrls.length,
    completed,
    failed,
    skipped,
    pending: remPending,
    needsJsCount,
    lastError: toUpdate.find((u) => u.status === "failed")?.error ?? job.progress.lastError,
  };
  job.status = remPending === 0 ? "complete" : "pending";
  job.updatedAt = new Date().toISOString();
  await store.saveCrawlJob(job);
  return job;
}

