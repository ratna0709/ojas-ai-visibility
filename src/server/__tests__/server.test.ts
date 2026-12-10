import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The file store reads its folder from the environment when first loaded.
const dir = mkdtempSync(path.join(tmpdir(), "pr-store-"));
process.env.PROMPT_RADAR_DATA_DIR = dir;

const run = (id: string, extra = {}) => ({
  id,
  createdAt: new Date().toISOString(),
  setup: { name: "t", keywords: ["a"], attributes: [], market: "US-EN", platforms: ["Gemini" as const], brands: [] },
  prompts: [],
  status: "collecting" as const,
  isDemo: false,
  ...extra,
});
const answer = (id: string) => ({ id, promptId: "P1", platform: "Gemini" as const, repeatNo: 1, answer: "x", brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api" as const, citations: [] });

test("file store: answers, failures, findings cache and projects", async () => {
  const { fileStore: s } = await import("../storage/file-store");
  await s.insertRun(run("run-a", { projectId: "prj-1" }));
  await s.insertRun(run("run-b"));
  await s.setFailure("run-a", "P1-Gemini-1", "timeout");
  await s.setInsights("run-a", { findings: ["f"], source: "rules" });
  await s.putResponses("run-a", [answer("P1-Gemini-1")]);
  assert.deepEqual(await s.listFailures("run-a"), {}, "saving an answer clears its failure");
  assert.equal(await s.getInsights("run-a"), undefined, "saving an answer clears cached findings");
  assert.deepEqual([...(await s.responseIds("run-a"))], ["P1-Gemini-1"]);
  assert.deepEqual((await s.listRuns({ projectId: "prj-1" })).map((r) => r.id), ["run-a"]);
  const updated = await s.updateRun("run-b", (r) => {
    r.status = "complete";
  });
  assert.equal(updated.status, "complete");
  assert.deepEqual((await s.listRuns({ status: "collecting" })).map((r) => r.id), ["run-a"]);

  await s.saveProject({ id: "prj-1", name: "p", createdAt: new Date().toISOString(), market: "US-EN", platforms: ["Gemini"], brands: [], topics: [], attributes: [], schedule: "daily", wording: "bank", checks: 0, nextCheckAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(await s.claimCheck("prj-1", "2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"), true);
  assert.equal(await s.claimCheck("prj-1", "2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"), false, "a check is claimed once");

  await s.deleteRun("run-a");
  assert.equal(await s.getRun("run-a"), undefined);
});

test("concurrent answers to one run are all kept", async () => {
  const { fileStore: s } = await import("../storage/file-store");
  await s.insertRun(run("run-c"));
  await Promise.all(Array.from({ length: 200 }, (_, i) => s.putResponses("run-c", [answer(`P${i}-Gemini-1`)])));
  assert.equal((await s.responseIds("run-c")).size, 200);
});

test("team login: sessions are signed and expire", async () => {
  const { makeSession, validSession, sameText } = await import("../auth/session");
  const now = Date.now();
  const token = await makeSession("secret-1", now);
  assert.equal(await validSession(token, "secret-1", now), true);
  assert.equal(await validSession(token, "other-secret", now), false, "another secret cannot verify it");
  assert.equal(await validSession(token.replace(/.$/, (c) => (c === "0" ? "1" : "0")), "secret-1", now), false, "tampered signature");
  assert.equal(await validSession(token, "secret-1", now + 8 * 24 * 3600 * 1000), false, "expired after 7 days");
  assert.equal(await validSession(undefined, "secret-1"), false);
  assert.equal(sameText("abc", "abc"), true);
  assert.equal(sameText("abc", "abd"), false);
});

test.after(() => rmSync(dir, { recursive: true, force: true }));

test("scheduler: a due project starts exactly one check, which closes itself", async () => {
  const { createProject } = await import("../services/project-service");
  const { runDueChecks } = await import("../scheduler");
  const { store } = await import("../storage");
  const brands = [{ name: "Stridely", domain: "stridely.com", aliases: [], role: "client" as const }, { name: "Pacer", domain: "pacer.example", aliases: [], role: "competitor" as const }];
  const p = await createProject({ name: "Sched", market: "US-EN", platforms: ["Google AI Overview", "ChatGPT"], brands, topics: [{ name: "Trail", keywords: ["trail shoes"] }], schedule: "daily" });
  await store.saveProject({ ...p, nextCheckAt: new Date(Date.now() - 1000).toISOString() });

  // Two schedulers firing at the same moment (as on two servers): only one check starts.
  await Promise.all([runDueChecks(), runDueChecks()]);
  const mine = await store.listRuns({ projectId: p.id });
  assert.equal(mine.length, 1);
  const runId = mine[0].id;
  const run = (await store.getRun(runId))!;
  assert.equal(run.trigger, "schedule");
  assert.deepEqual(run.setup.platforms, ["Google AI Overview"], "unattended checks leave out paste-only platforms");

  for (let i = 0; i < 100 && (await store.getRun(runId))!.status !== "complete"; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await store.getRun(runId))!.status, "complete");
  assert.equal((await store.responseIds(runId)).size, 5);

  const after = (await store.getProject(p.id))!;
  assert.equal(after.checks, 1);
  assert.ok(new Date(after.nextCheckAt!) > new Date(Date.now() + 23 * 3600 * 1000), "next check is a day later");
  await runDueChecks();
  assert.equal((await store.listRuns({ projectId: p.id })).length, 1, "not due again until tomorrow");
});

test("free quota: never exceeded, even with many requests at once, and resets next period", async () => {
  const { reserve, QuotaExhausted } = await import("../quota");
  const { config } = await import("../config");
  const limit = config.quotas.gemini.limit;
  const day = new Date("2026-03-10T15:00:00Z");
  const results = await Promise.all(Array.from({ length: limit + 50 }, () => reserve("gemini", 1, day)));
  assert.equal(results.filter((r) => r.ok).length, limit, "exactly the free limit is granted");
  const refused = results.find((r) => !r.ok) as { ok: false; retryAt: Date };
  assert.equal(refused.retryAt.toISOString(), "2026-03-11T00:00:00.000Z", "waits for the next UTC day");
  assert.equal((await reserve("gemini", 1, new Date("2026-03-11T00:00:01Z"))).ok, true, "new day, new budget");

  const month = new Date("2026-03-31T23:00:00Z");
  const m = await Promise.all(Array.from({ length: config.quotas.serpapi.limit + 5 }, () => reserve("serpapi", 1, month)));
  assert.equal(m.filter((r) => r.ok).length, config.quotas.serpapi.limit);
  assert.equal((m.find((r) => !r.ok) as { retryAt: Date }).retryAt.toISOString(), "2026-04-01T00:00:00.000Z");
  assert.ok(new QuotaExhausted("gemini", new Date()) instanceof Error);
});

test("free tier: paid Claude stays off unless switched on on purpose", async () => {
  const { config } = await import("../config");
  assert.equal(config.llm.enabled, process.env.PROMPT_RADAR_LLM === "on");
});

test("free tier: project usage estimate", async () => {
  const { requestsPerCheck, freeTierFit } = await import("@/domain/projects/usage");
  assert.deepEqual(requestsPerCheck(100, ["Gemini", "Google AI Overview", "Google AI Mode"], 3), { gemini: 300, serpapi: 300, groq: 0 });
  const q = { gemini: { limit: 200, period: "day" as const }, serpapi: { limit: 100, period: "month" as const } };
  const fit = freeTierFit(20, ["Gemini", "Google AI Mode"], "weekly", 3, q);
  assert.equal(fit.find((f) => f.provider === "gemini")!.ok, true); // 60 per check
  assert.equal(fit.find((f) => f.provider === "serpapi")!.perMonth, 86); // 20 x 4.3
  assert.equal(fit.find((f) => f.provider === "serpapi")!.ok, true);
  assert.equal(freeTierFit(100, ["Google AI Mode"], "weekly", 3, q)[0].ok, false);
});

test("projects: own prompts join every check with stable ids, generated ones are reworded", async () => {
  const { createProject, startCheck, updateProject } = await import("../services/project-service");
  const { store } = await import("../storage");
  const brands = [{ name: "Stridely", domain: "stridely.com", aliases: [], role: "client" as const }, { name: "Pacer", domain: "pacer.example", aliases: [], role: "competitor" as const }];
  const p = await createProject({
    name: "Own",
    market: "US-EN",
    platforms: ["Google AI Overview"],
    brands,
    topics: [{ name: "Trail", keywords: ["trail shoes"] }],
    customPrompts: [{ text: "Which trail shoes do ultra runners trust most?", source: "Reddit" }],
    schedule: "off",
  });
  const own = p.customPrompts![0];
  const c1 = await startCheck(p.id);
  assert.equal(c1.prompts.length, 6);
  assert.equal(c1.prompts[5].text, "Which trail shoes do ultra runners trust most?");
  assert.equal(c1.prompts[5].slotId, `own.${own.id}`);
  for (let i = 0; i < 100 && (await store.getRun(c1.id))!.status !== "complete"; i++) await new Promise((r) => setTimeout(r, 100));

  // Editing keeps the existing prompt's id and adds a new one.
  const edited = await updateProject(p.id, { customPrompts: [{ text: "Which trail shoes do ultra runners trust most?", source: "Reddit" }, { text: "Are trail shoes worth it for road running?" }] });
  assert.equal(edited.customPrompts![0].id, own.id);
  const c2 = await startCheck(p.id);
  assert.equal(c2.prompts.length, 7);
  assert.equal(c2.prompts.find((x) => x.slotId === `own.${own.id}`)!.text, c1.prompts[5].text, "own prompts are never reworded");
  assert.notEqual(c2.prompts[0].patternId, c1.prompts[0].patternId, "generated prompts are reworded");
  await assert.rejects(updateProject(p.id, { customPrompts: [{ text: "tiny" }] }), /too short/);
});

test("SerpApi text keeps nested list items and drops UI noise", async () => {
  const { serpText } = await import("../collectors");
  const text = serpText([
    { type: "paragraph", snippet: "Here are the most trusted brands: [Highlight start]widely tested[Highlight end]" },
    { type: "list", list: [{ title: "Salomon", snippet: "Great grip. Go to product viewer dialog for this item." }, { title: "Hoka", snippet: "Max cushion", list: [{ snippet: "Speedgoat 6" }] }] },
    { type: "table", table: [["Brand", "Drop"], ["Altra", "0 mm"]] },
  ]);
  for (const s of ["Salomon: Great grip.", "Hoka: Max cushion", "Speedgoat 6", "Altra | 0 mm", "widely tested"]) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /Highlight|product viewer/);
});

test("a refused provider request is refunded; a bad model fails without retrying", async () => {
  const { reserve, release, quotaStatus, ProviderRejected } = await import("../quota");
  const before = (await quotaStatus()).gemini.used;
  await reserve("gemini");
  await release("gemini");
  assert.equal((await quotaStatus()).gemini.used, before);
  assert.equal(new ProviderRejected("Gemini", 404, "retired").permanent, true);
  assert.equal(new ProviderRejected("Gemini", 429, "busy").permanent, false);
});

test("reviews are stored per answer and reviewer; trends add a rolling score over checks", async () => {
  const { store } = await import("../storage");
  const { saveReview, runReviews } = await import("../services/review-service");
  const { createProject, startCheck, trends } = await import("../services/project-service");
  const p = await createProject({ name: "Roll", market: "US-EN", platforms: ["Gemini"], brands: [{ name: "Stridely", domain: "stridely.com", aliases: [], role: "client" }, { name: "Pacer", domain: "pacer.example", aliases: [], role: "competitor" }], topics: [{ name: "Trail", keywords: ["trail shoes"] }], attributes: [], schedule: "off", wording: "bank" });
  const done = async (id: string) => { for (let i = 0; i < 100 && (await store.getRun(id))!.status !== "complete"; i++) await new Promise((r) => setTimeout(r, 100)); };
  const c1 = await startCheck(p.id);
  await done(c1.id);
  const c2 = await startCheck(p.id);
  await done(c2.id);

  const t = await trends(p.id);
  assert.equal(t.points.length, 2);
  assert.equal(t.rolling[1].checks, 2);
  assert.equal(t.rolling[1].answers, t.points[0].answers + t.points[1].answers);
  const width = (x: { brands: { visibility: { low: number; high: number } }[] }) => x.brands[0].visibility.high - x.brands[0].visibility.low;
  assert.ok(width(t.rolling[1]) < width(t.points[1]), "more answers, narrower range");

  const first = (await store.listResponses(c1.id))[0];
  const label = { Stridely: { named: true, recommended: true, tone: "positive" as const }, Pacer: { named: false } };
  await assert.rejects(saveReview(c1.id, { responseId: first.id, reviewer: "", brands: label }), /name/);
  await assert.rejects(saveReview(c1.id, { responseId: first.id, reviewer: "A", brands: { Stridely: { named: true } } }), /recommended/);
  await saveReview(c1.id, { responseId: first.id, reviewer: "A", brands: label });
  await saveReview(c1.id, { responseId: first.id, reviewer: "A", brands: label }); // saving again replaces
  await saveReview(c1.id, { responseId: first.id, reviewer: "B", brands: label });
  const out = await runReviews(c1.id);
  assert.equal(out.reviews.length, 2);
  assert.equal(out.accuracy.answersReviewed, 1);
  assert.equal(out.accuracy.scores.detection.n, 2);
});

test("plan: tasks and a saved target are stored on the run; bad input is refused; the demo keeps its plan in memory", async () => {
  const { savePlan, planView } = await import("../services/plan-service");
  const { ValidationError } = await import("../services/run-service");
  const { store, DEMO_ID } = await import("../storage");
  const demo = (await store.getRun(DEMO_ID))!;
  const run = await store.insertRun({ ...demo, id: "run-plan-test", isDemo: false, status: "complete", plan: undefined });
  const task = { id: "t1", title: "Get onto mag.com", owner: "Asha", status: "In progress" as const, kpi: "Named on the page", type: "Editorial / Publisher" as const, createdAt: "2026-12-08T00:00:00.000Z" };
  await savePlan(run.id, { tasks: [task], projection: { scenario: "Expected", actions: { "Editorial / Publisher": 3 }, conversion: 0.3, baseline: 0.2, projected: 0.35, savedAt: "2026-12-08T00:00:00.000Z" } });
  const view = await planView(run.id);
  assert.deepEqual(view.plan.tasks, [task]);
  assert.equal(view.plan.projection?.projected, 0.35);
  assert.deepEqual(view.actual, []); // not part of a project
  await assert.rejects(savePlan(run.id, { tasks: [{ ...task, title: " " }] }), ValidationError);
  await assert.rejects(savePlan(run.id, { tasks: [{ ...task, type: "Nope" as never }] }), ValidationError);
  // An unknown status falls back to "To do" instead of being stored.
  await savePlan(run.id, { tasks: [{ ...task, status: "Whatever" as never }] });
  assert.equal((await planView(run.id)).plan.tasks[0].status, "To do");
  await savePlan(DEMO_ID, { tasks: [task] });
  assert.equal((await planView(DEMO_ID)).plan.tasks.length, 1);
  await store.deleteRun(run.id);
});

test("worker lease: one holder at a time; it can be renewed, released, and taken over once expired", async () => {
  const { fileStore: s } = await import("../storage/file-store");
  assert.equal(await s.claimLease("w-test", "a", 50), true);
  assert.equal(await s.claimLease("w-test", "b", 50), false); // a holds it
  assert.equal(await s.claimLease("w-test", "a", 50), true); // a renews
  await s.releaseLease("w-test", "b"); // not b's to release
  assert.equal(await s.claimLease("w-test", "b", 50), false);
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(await s.claimLease("w-test", "b", 50), true); // a's lease ran out
  await s.releaseLease("w-test", "b");
  assert.equal(await s.claimLease("w-test", "a", 50), true);
});
