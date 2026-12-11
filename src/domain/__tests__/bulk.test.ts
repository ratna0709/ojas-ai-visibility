import { test } from "node:test";
import assert from "node:assert/strict";
import { exportSheet, parseBulk } from "../capture/bulk";
import { parseCitations } from "../classification/classify";
import type { Prompt } from "../types";

const P = (id: string, text: string) => ({ id, text, intent: "Informational", keyword: "saree" }) as Prompt;
const PROMPTS = [P("INF-01", "What is a georgette saree?"), P("INF-02", "How to drape a georgette saree?")];

test("exported sheet round-trips: filled answers come back with their links", () => {
  const sheet = exportSheet(PROMPTS, "Perplexity", "Test");
  const filled = sheet.replace(
    /(=== INF-01 ===[\s\S]*?ANSWER:\n)\(paste the full answer here, with its sources\/links\)/,
    "$1Georgette is a light fabric [1].\n\nSources:\n[1] https://www.vogue.in/fashion/georgette?utm_source=chatgpt.com",
  );
  const { answers, format } = parseBulk(filled, PROMPTS);
  assert.equal(format, "sheet");
  assert.equal(answers.length, 1, "the untouched INF-02 slot is skipped");
  assert.equal(answers[0].promptId, "INF-01");
  assert.deepEqual(parseCitations(answers[0].text), ["https://www.vogue.in/fashion/georgette"], "tracking tag removed");
});

test("ChatGPT export: user message matched by wording, reply and cited links taken", () => {
  const conv = {
    mapping: {
      a: { message: { author: { role: "user" }, content: { parts: ["what is a georgette saree"] } }, children: ["b"] },
      b: {
        message: { author: { role: "assistant" }, content: { parts: ["A sheer, light fabric saree."] }, metadata: { content_references: [{ url: "https://en.wikipedia.org/wiki/Georgette" }] }, create_time: 5 },
        children: [],
      },
    },
  };
  const { answers, format } = parseBulk(JSON.stringify([conv]), PROMPTS);
  assert.equal(format, "chatgpt-export");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].promptId, "INF-01");
  assert.deepEqual(parseCitations(answers[0].text), ["https://en.wikipedia.org/wiki/Georgette"]);
});

test("a batch reply from ChatGPT imports: bolded markers, answers and source links", async () => {
  const { batchMessage } = await import("../capture/bulk");
  assert.match(batchMessage(PROMPTS, "India-EN"), /=== INF-02 ===\nHow to drape/);
  const reply = "**=== INF-01 ===**\nA light fabric saree. Try Nalli.\nSources:\nhttps://www.nalli.com/georgette?utm_source=chatgpt.com\n\n### === INF-02 ===\nPleat it neatly.\nSources:\nhttps://www.vogue.in/drape";
  const { answers } = parseBulk(reply, PROMPTS);
  assert.deepEqual(answers.map((a) => a.promptId), ["INF-01", "INF-02"]);
  assert.deepEqual(parseCitations(answers[0].text), ["https://www.nalli.com/georgette"]);
});

test("citations are split by channel: Instagram, YouTube, Reddit, listicles", async () => {
  const { channelOf } = await import("../analytics/channels");
  const c = (url: string, sourceType = "Other", title = "") => ({ url, domain: new URL(url).hostname, title, sourceType }) as never;
  assert.equal(channelOf(c("https://www.instagram.com/p/abc/", "Social")), "Instagram");
  assert.equal(channelOf(c("https://youtu.be/xyz", "Video")), "YouTube");
  assert.equal(channelOf(c("https://www.reddit.com/r/india/comments/1", "UGC / Forum")), "Reddit");
  assert.equal(channelOf(c("https://www.vogue.in/fashion/10-best-saree-brands", "Editorial / Publisher")), "AI listicles");
  assert.equal(channelOf(c("https://blog.example.com/guide", "Other", "Top 15 saree brands in India")), "AI listicles");
  assert.equal(channelOf(c("https://www.myntra.com/sarees", "Marketplace")), "Marketplaces");
  assert.equal(channelOf(c("https://nalli.com/", "Competitor site")), "Competitor sites");
});

test("escaped and repeated markers still import once each", () => {
  const raw = "=== INF-01 ===\nfirst\n\\=== INF-02 ===\nshort\n=== INF-02 ===\nthe longer answer";
  const { answers } = parseBulk(raw, PROMPTS);
  assert.deepEqual(answers.map((a) => a.promptId).sort(), ["INF-01", "INF-02"]);
  assert.equal(answers.find((a) => a.promptId === "INF-02")?.text, "the longer answer");
});
