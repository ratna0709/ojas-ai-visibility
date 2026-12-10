import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboard } from "../analytics/dashboard";
import type { Brand, Prompt, Response } from "../types";

const BRANDS: Brand[] = [
  { name: "Stridely", domain: "stridely.com", aliases: [], role: "client" },
  { name: "Pacer", domain: "pacer.example", aliases: [], role: "competitor" },
];
const P = (id: string, intent: Prompt["intent"], branded = false): Prompt => ({ id, intent, keyword: "shoes", patternNo: 1, text: `${id} shoes?`, branded });
const R = (id: string, promptId: string, platform: Response["platform"], answer: string, cites: string[] = []): Response => ({
  id, promptId, platform, repeatNo: 1, answer, brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api",
  citations: cites.map((u, i) => ({ position: i + 1, url: u, domain: new URL(u).hostname.replace(/^www\./, ""), title: u, sourceType: "Client site", pageType: "Other", method: "rule", confidence: 1, featuresClient: null, featuresCompetitors: [] }) as unknown as Response["citations"][number]),
});

test("dashboard: score, mentions, citations, splits; branded prompts left out", () => {
  const prompts = [P("P1", "Commercial"), P("P2", "Informational"), P("P3", "Commercial", true)];
  const rs = [
    R("a", "P1", "Gemini", "Stridely and Pacer are good.", ["https://www.stridely.com/run", "https://x.com/a"]),
    R("b", "P1", "Google AI Mode", "Pacer is best."),
    R("c", "P2", "Gemini", "Stridely is a brand.", ["https://stridely.com/run"]),
    R("d", "P2", "Google AI Mode", "No brands here."),
    R("e", "P3", "Gemini", "Stridely Stridely."),
    { ...R("f", "P1", "Gemini", ""), aioPresent: false },
  ];
  const d = dashboard(rs, prompts, BRANDS);
  assert.equal(d.answers, 4);
  assert.equal(d.mentions, 2);
  assert.equal(d.score, 50);
  assert.equal(d.citations, 2);
  assert.equal(d.citedPages.length, 2);
  assert.equal(d.byPlatform.find((p) => p.platform === "Gemini")!.visibility.value, 1);
  assert.equal(d.byPlatform.find((p) => p.platform === "Google AI Mode")!.visibility.value, 0);
  assert.equal(d.prompts.length, 2);
  assert.ok(d.prompts.find((p) => p.id === "P1")!.clientCited);
});
