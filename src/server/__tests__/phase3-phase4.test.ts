import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dataDir = mkdtempSync(path.join(tmpdir(), "ojas-p34-"));
process.env.PROMPT_RADAR_DATA_DIR = dataDir;
delete process.env.DATABASE_URL;
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;
delete process.env.TAVILY_API_KEY;

test("Phase 3 & 4: Citation Intelligence state machine + Prompt Research 8-step workflow", async () => {
  const { store } = await import("../storage");
  const { startCitationIntelligence, stepCitationIntelligence } = await import("../services/citation-intelligence");
  const { createPromptResearchSession, runPromptResearchStep, importSalesFileOrText, generatePromptsFromResearch, sendApprovedPromptsToProject } = await import("../services/prompt-research");

  const now = new Date().toISOString();
  await store.insertRun({
    id: "run-ci-test",
    createdAt: now,
    status: "complete",
    isDemo: false,
    setup: {
      name: "Test Run",
      keywords: ["running shoes"],
      attributes: ["cushioning"],
      market: "India-EN",
      platforms: ["Gemini"],
      brands: [{ name: "Acme", domain: "", aliases: [], role: "client" }],
    },
    prompts: [{ id: "p1", intent: "Informational", keyword: "running shoes", patternNo: 1, text: "Best running shoes for marathon?" }],
  });

  await store.putResponses("run-ci-test", [
    {
      id: "p1-Gemini-1",
      promptId: "p1",
      platform: "Gemini",
      repeatNo: 1,
      answer: "1. Brooks Ghost 16 is recommended because it offers great cushioning compared to older models.\n2. Hoka Clifton 9 is ideal for daily training.",
      brandsMentioned: ["Brooks"],
      clientMentioned: false,
      clientPosition: null,
      aioPresent: false,
      capture: "api",
      citations: [],
    },
  ]);

  await startCitationIntelligence("run-ci-test");
  let report = await stepCitationIntelligence("run-ci-test");
  while (report.status !== "complete" && report.status !== "failed") {
    report = await stepCitationIntelligence("run-ci-test");
  }
  assert.equal(report.status, "complete");
  assert.equal(report.coverage.answersAnalyzed, 1);

  // Prompt Research 8-step flow + handoff to Project
  await store.saveProject({
    id: "proj-pr-1",
    name: "Acme Shoes",
    createdAt: now,
    market: "India-EN",
    platforms: ["Gemini"],
    brands: [{ name: "Acme", domain: "acme.example", aliases: [], role: "client" }],
    topics: [],
    attributes: [],
    schedule: "off",
    wording: "bank",
    checks: 0,
  });

  const session = await createPromptResearchSession({
    name: "Acme Research",
    clientDomain: "acme.example",
    projectId: "proj-pr-1",
  });
  const imported = await importSalesFileOrText(session.id, { text: "Are Acme shoes waterproof?\nAcme vs Brooks durability" });
  assert.equal(imported.length, 2);

  // Step 7 (Aggregator) & Step 8 (Community) must report unavailable/approval required without credentials
  const s7 = await runPromptResearchStep(session.id, 7);
  assert.equal(s7.source.availability, "needs_approval");
  assert.equal(s7.source.status, "skipped");

  const s8 = await runPromptResearchStep(session.id, 8);
  assert.equal(s8.source.availability, "needs_credentials");
  assert.equal(s8.source.status, "skipped");

  const prompts = await generatePromptsFromResearch(session.id);
  assert.ok(prompts.length >= 2);

  const sent = await sendApprovedPromptsToProject(session.id, "proj-pr-1");
  assert.equal(sent.added, prompts.length);

  rmSync(dataDir, { recursive: true, force: true });
});

