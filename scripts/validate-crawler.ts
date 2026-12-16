/**
 * Real-world crawler validation script:
 * Compares Node fallback vs. Crawl4AI (when CRAWL4AI_URL is set) on:
 *   1. Complete multi-page website crawl (internal links + pagination)
 *   2. Individual citation URLs (static HTML + JS-rendered pages)
 *
 * Usage: npx tsx scripts/validate-crawler.ts
 */
import { createCrawlJob, crawlSingleUrl, stepCrawlJob } from "../src/server/crawler/crawler-service";
import { crawl4aiConfigured } from "../src/server/crawler/crawl4ai-client";

async function main() {
  const siteRoot = process.env.TEST_SITE_URL ?? "https://books.toscrape.com/";
  const citationUrls = [
    "https://en.wikipedia.org/wiki/Search_engine_optimization",
    "https://developers.google.com/search/docs/fundamentals/seo-starter-guide",
  ];

  console.log("=== OJAS Shared Crawler Real-World Validation ===");
  console.log("Crawl4AI configured:", crawl4aiConfigured());

  // 1. Multi-page website crawl
  const t0 = Date.now();
  let job = await createCrawlJob({
    scope: "site",
    projectId: "validation-test",
    config: {
      seeds: [siteRoot],
      allowedDomains: [new URL(siteRoot).hostname.replace(/^www\./, "")],
      maxPages: 6,
      maxDepth: 2,
      respectRobots: true,
      rateLimitMs: 300,
      useBrowserWhenAvailable: true,
      cacheScopeKey: "validation-test",
      isPublicCitation: false,
    },
  });
  while (job.status !== "complete" && job.status !== "failed") {
    job = await stepCrawlJob(job.id, { batchSize: 3, budgetMs: 30_000 });
  }
  console.log(`Site Crawl (${siteRoot}):`, {
    durationMs: Date.now() - t0,
    progress: job.progress,
  });

  // 2. Citation URL crawl (Node vs Crawl4AI comparison)
  for (const url of citationUrls) {
    const tNode = Date.now();
    const nodeRes = await crawlSingleUrl(url, {
      scopeKey: "validation-node",
      isPublicCitation: true,
      respectRobots: true,
      rateLimitMs: 300,
      useBrowserWhenAvailable: false,
    });
    console.log(`[Node] ${url}:`, nodeRes.ok ? { ms: Date.now() - tNode, words: nodeRes.page.metadata.wordCount, sections: nodeRes.page.sections.length, faqs: nodeRes.page.faqs.length, needsJs: nodeRes.page.needsJs } : nodeRes.error);

    if (crawl4aiConfigured()) {
      const tC4 = Date.now();
      const c4Res = await crawlSingleUrl(url, {
        scopeKey: "validation-c4",
        isPublicCitation: true,
        respectRobots: true,
        rateLimitMs: 300,
        useBrowserWhenAvailable: true,
      });
      console.log(`[Crawl4AI] ${url}:`, c4Res.ok ? { ms: Date.now() - tC4, words: c4Res.page.metadata.wordCount, sections: c4Res.page.sections.length, faqs: c4Res.page.faqs.length, needsJs: c4Res.page.needsJs } : c4Res.error);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

