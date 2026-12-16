import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dataDir = mkdtempSync(path.join(tmpdir(), "ojas-phase1-"));
process.env.PROMPT_RADAR_DATA_DIR = dataDir;
delete process.env.DATABASE_URL;

test("Phase 1: scoped extracted_pages isolation and store round-trips", async () => {
  const { store } = await import("../storage");
  const { reserve, quotaStatus } = await import("../quota");

  const now = new Date().toISOString();
  await store.saveCrawlJob({
    id: "crawl-test-1",
    projectId: "proj-a",
    scope: "site",
    status: "running",
    config: {
      seeds: ["https://example.com"],
      maxPages: 10,
      maxDepth: 2,
      respectRobots: true,
      rateLimitMs: 500,
      cacheScopeKey: "proj-a",
    },
    progress: { totalDiscovered: 1, completed: 0, failed: 0, skipped: 0, pending: 1, needsJsCount: 0 },
    createdAt: now,
    updatedAt: now,
  });

  const job = await store.getCrawlJob("crawl-test-1");
  assert.equal(job?.projectId, "proj-a");

  await store.putExtractedPage({
    scopeKey: "proj-a",
    urlHash: "hash-1",
    url: "https://example.com/pricing",
    normalizedUrl: "example.com/pricing",
    domain: "example.com",
    contentHash: "abc123",
    isPublicCitation: false,
    title: "Pricing",
    fullText: "Starter plan $10/mo",
    markdown: "# Pricing\nStarter plan $10/mo",
    metadata: { schemaTypes: [], wordCount: 4, imageCount: 0, hasVideo: false },
    sections: [{ level: 1, heading: "Pricing", paragraphs: ["Starter plan $10/mo"] }],
    faqs: [],
    tables: [],
    lists: [],
    entities: ["Starter"],
    topics: ["pricing"],
    internalLinks: [],
    extractor: "node",
    needsJs: false,
    fetchedAt: now,
  });

  // Tenant/project isolation: proj-b must not see proj-a's cached page.
  assert.equal(await store.getExtractedPage("proj-b", "hash-1"), undefined);
  assert.equal((await store.listExtractedPages("proj-b")).length, 0);
  assert.equal((await store.getExtractedPage("proj-a", "hash-1"))?.title, "Pricing");

  // Quota tracking for Tavily.
  const r = await reserve("tavily", 1);
  assert.equal(r.ok, true);
  const qs = await quotaStatus();
  assert.equal(qs.tavily.used, 1);

  rmSync(dataDir, { recursive: true, force: true });
});
