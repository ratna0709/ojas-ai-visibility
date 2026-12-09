import { test } from "node:test";
import assert from "node:assert/strict";
import { unverifiedNumbers } from "../analytics/findings";
import { classifyIntent, generatePrompts } from "../prompts/engine";
import { checkPrompt, HARD } from "../prompts/validate";
import type { Brand } from "../types";

const KW = ["running shoes", "trail shoes", "sneakers", "gym shoes", "walking shoes"];
const AT = ["leather", "mesh"];
const BRANDS: Brand[] = [
  { name: "Stridely", domain: "stridely.com", aliases: ["Stridely"], role: "client" },
  { name: "Pacer", domain: "pacer.example", aliases: ["Pacer"], role: "competitor" },
];

test("v1 is fixed and unchanged", () => {
  const a = generatePrompts(KW, AT);
  assert.equal(a.length, 25);
  assert.deepEqual(a, generatePrompts(KW, AT));
});

test("v2: same seed same prompts, different seed different prompts", () => {
  const a = generatePrompts(KW, AT, { version: "v2", seed: 1 });
  assert.deepEqual(a, generatePrompts(KW, AT, { version: "v2", seed: 1 }));
  const b = generatePrompts(KW, AT, { version: "v2", seed: 2 });
  assert.ok(a.filter((p, i) => p.text === b[i].text).length < 5);
});

test("v2: every keyword once per intent, intent preserved, 5 styles per intent", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const ps = generatePrompts(KW, AT, { version: "v2", seed, market: "US-EN" });
    for (const intent of new Set(ps.map((p) => p.intent))) {
      const group = ps.filter((p) => p.intent === intent);
      assert.deepEqual(new Set(group.map((p) => p.keyword)).size, 5);
      assert.equal(new Set(group.map((p) => p.style)).size, 5);
    }
    for (const p of ps) assert.equal(classifyIntent(p.text), p.intent, p.text);
  }
});

test("validator rejects brand leaks, missing keyword and duplicates", () => {
  const slot = generatePrompts(KW, AT, { version: "v2", seed: 3 }).find((p) => p.intent === "Commercial")!;
  const ok = `Which ${slot.keyword} brands do runners actually recommend?`;
  assert.deepEqual(checkPrompt(ok, slot, [], BRANDS).filter((i) => HARD.includes(i)), []);
  assert.ok(checkPrompt(`Is Stridely good for ${slot.keyword}?`, slot, [], BRANDS).includes("brand-leak"));
  assert.ok(checkPrompt("Which brands do runners actually recommend?", slot, [], BRANDS).includes("missing-keyword"));
  assert.ok(checkPrompt(ok, slot, [ok], BRANDS).includes("near-duplicate"));
});

test("finding number check only allows numbers present in the facts", () => {
  const facts = { client: { mentionRate: "12%" }, answers: 140 };
  assert.deepEqual(unverifiedNumbers("The client appears in 12% of 140 answers.", facts), []);
  assert.deepEqual(unverifiedNumbers("The client appears in 15% of answers.", facts), ["15%"]);
});

test("answer analysis: rank, recommendation and sentiment per brand", async () => {
  const { analyzeAnswer } = await import("../analysis/answer-analysis");
  const answer = [
    "Here are good options for trail shoes.",
    "1. Pacer is the best all-round pick, praised for durable, comfortable soles.",
    "2. Stridely offers a wide range across price points.",
    "Some buyers avoid Bolt because of complaints about sizing and slow delivery.",
  ].join("\n");
  const brands: Brand[] = [...BRANDS, { name: "Bolt", domain: "bolt.example", aliases: [], role: "competitor" }];
  const out = analyzeAnswer(answer, brands);
  assert.deepEqual(out.map((b) => [b.brand, b.rank]), [["Pacer", 1], ["Stridely", 2], ["Bolt", 3]]);
  const by = Object.fromEntries(out.map((b) => [b.brand, b]));
  assert.equal(by.Pacer.recommended, true);
  assert.ok(by.Pacer.sentiment > 0.5);
  assert.equal(by.Stridely.recommended, true); // listed, neutral
  assert.equal(by.Stridely.sentiment, 0);
  assert.equal(by.Bolt.recommended, false);
  assert.ok(by.Bolt.sentiment < 0);
  assert.ok(answer.includes(by.Pacer.evidence));
  // negation flips: "not reliable" is negative
  assert.ok(analyzeAnswer("Pacer is not reliable.", BRANDS)[0].sentiment < 0);
  // no tracked brand named -> nothing
  assert.deepEqual(analyzeAnswer("Look for a firm heel counter.", BRANDS), []);
});

test("rates carry a 95% range that narrows with more answers", async () => {
  const { wilson, clearlyDifferent } = await import("../analytics/stats");
  const small = wilson(3, 10);
  const big = wilson(300, 1000);
  assert.equal(small.value, 0.3);
  assert.ok(small.low < 0.3 && small.high > 0.3);
  assert.ok(big.high - big.low < small.high - small.low);
  assert.equal(clearlyDifferent(wilson(3, 10), wilson(5, 10)), false);
  assert.equal(clearlyDifferent(wilson(100, 1000), wilson(400, 1000)), true);
});

test("brand metrics: visibility, position, share of voice and consistency", async () => {
  const { brandMetrics } = await import("../analytics/brand-metrics");
  const mk = (id: string, promptId: string, answer: string) =>
    ({ id, promptId, platform: "Gemini", repeatNo: 1, answer, brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api", citations: [] }) as never;
  const rs = [mk("a", "p1", "Pacer then Stridely."), mk("b", "p1", "Pacer only."), mk("c", "p2", "Nothing here."), mk("d", "p2", "Stridely is great.")];
  const m = Object.fromEntries(brandMetrics(rs, BRANDS).map((b) => [b.name, b]));
  assert.equal(m.Pacer.visibility.value, 0.5);
  assert.equal(m.Stridely.avgPosition!.value, 1.5);
  assert.equal(m.Pacer.shareOfVoice, 0.5);
  assert.equal(m.Pacer.consistency!.value, 1); // in both repeats of p1
  assert.equal(m.Stridely.consistency!.value, 0); // never in every repeat
});

test("prompt sets: topics make stable slots, capped at 100", async () => {
  const { slotsFor, MAX_PROMPTS } = await import("../prompts/prompt-set");
  const slots = slotsFor([
    { name: "Trail", keywords: ["trail shoes", "hiking shoes"] },
    { name: "Road", keywords: ["running shoes"] },
  ]);
  assert.equal(slots.length, 15); // (2 + 1) keywords x 5 intents
  assert.equal(new Set(slots.map((s) => s.id)).size, 15);
  assert.deepEqual(slotsFor([{ name: "Trail", keywords: ["trail shoes", "hiking shoes"] }]).map((s) => s.id), slots.slice(0, 10).map((s) => s.id));
  const many = Array.from({ length: 5 }, (_, i) => ({ name: `T${i}`, keywords: ["a shoes", "b shoes", "c shoes", "d shoes", "e shoes"] }));
  assert.throws(() => slotsFor(many), /limit is 100/);
  assert.equal(slotsFor(many.slice(0, 4)).length, MAX_PROMPTS);
  assert.throws(() => slotsFor([{ name: "X", keywords: ["1", "2", "3", "4", "5", "6"] }]), /more than 5/);
});

test("prompt sets: every check rewords every slot, keeps its intent and keyword", async () => {
  const { slotsFor, fillSlots, patternsOf } = await import("../prompts/prompt-set");
  const slots = slotsFor([
    { name: "Trail", keywords: ["trail shoes", "hiking shoes", "trail runners"] },
    { name: "Road", keywords: ["running shoes", "marathon shoes"] },
  ]);
  let prev: Record<string, string> | undefined;
  for (let check = 1; check <= 30; check++) {
    const ps = fillSlots(slots, { seed: check * 7919, market: "US-EN", attributes: ["mesh", "leather"], previous: prev });
    ps.forEach((p, i) => {
      assert.equal(p.slotId, slots[i].id);
      assert.equal(classifyIntent(p.text), slots[i].intent, p.text);
      assert.ok(p.text.toLowerCase().includes(slots[i].keyword.split(" ")[0]), p.text);
      if (prev) assert.notEqual(p.patternId, prev[p.slotId!], `slot ${p.slotId} repeated its pattern`);
    });
    prev = patternsOf(ps);
  }
});

test("cited pages: same page merged across tracking links, gaps flagged", async () => {
  const { citedPages, normalizeUrl } = await import("../analytics/cited-pages");
  assert.equal(normalizeUrl("https://www.Example.com/best-shoes/?utm_source=x&b=2&a=1#top"), "example.com/best-shoes?a=1&b=2");
  const cite = (url: string, position: number, featuresClient: boolean | null, comps: string[]) =>
    ({ position, url, domain: "runnersworld.example", title: "Best trail shoes", sourceType: "Editorial / Publisher", pageType: "Listicle", method: "dictionary", confidence: 1, featuresClient, featuresCompetitors: comps }) as const;
  const resp = (id: string, promptId: string, citations: unknown[]) =>
    ({ id, promptId, platform: "Gemini", repeatNo: 1, answer: "", brandsMentioned: ["Pacer"], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api", citations }) as never;
  const prompts = [{ id: "P1", intent: "Commercial", keyword: "trail shoes", patternNo: 0, text: "best trail shoes" }] as never;
  const pages = citedPages(
    [
      resp("a", "P1", [cite("https://www.runnersworld.example/best/?utm_source=gemini", 1, false, ["Pacer"])]),
      resp("b", "P1", [cite("https://runnersworld.example/best", 3, false, ["Pacer"])]),
      resp("c", "P1", [cite("https://stridely.com/shoes", 2, true, [])]),
    ],
    prompts,
    BRANDS,
  );
  assert.equal(pages.length, 2);
  const top = pages[0];
  assert.equal(top.url, "runnersworld.example/best");
  assert.equal(top.answers, 2);
  assert.equal(top.avgPosition, 2);
  assert.equal(top.gap, true, "features a competitor, not the client");
  assert.equal(pages[1].gap, false);
});

test("own prompts: asked word for word, intent detected, branded ones flagged and excluded", async () => {
  const { customToPrompts, checkCustom, numberPrompts } = await import("../prompts/prompt-set");
  const { brandMetrics } = await import("../analytics/brand-metrics");
  const topics = [{ name: "Trail", keywords: ["trail shoes"] }];
  const ps = numberPrompts(
    customToPrompts(
      [
        { id: "a1", text: "  Where to buy  trail shoes with free returns? ", source: "Search Console" },
        { id: "b2", text: "Is Stridely good for trail shoes?" },
      ],
      topics,
      BRANDS,
    ),
  );
  assert.equal(ps[0].text, "Where to buy trail shoes with free returns?");
  assert.equal(ps[0].intent, "Transactional");
  assert.equal(ps[0].keyword, "trail shoes");
  assert.equal(ps[0].slotId, "own.a1");
  assert.equal(ps[0].source, "Search Console");
  assert.equal(ps[0].branded, false);
  assert.equal(ps[1].branded, true);
  assert.deepEqual(ps.map((p) => p.id), ["P001", "P002"]);

  assert.match(checkCustom([{ id: "x", text: "short" }], 0).join(), /too short/);
  assert.match(checkCustom([{ id: "x", text: "best trail shoes?" }, { id: "y", text: "Best trail  shoes?" }], 0).join(), /repeats/);
  assert.match(checkCustom([{ id: "x", text: "best trail shoes?" }], 100).join(), /limit is 100/);

  // The branded prompt's answer names Stridely, but it must not count towards visibility.
  const mk = (id: string, promptId: string, answer: string) =>
    ({ id, promptId, platform: "Gemini", repeatNo: 1, answer, brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api", citations: [] }) as never;
  const m = brandMetrics([mk("1", "P001", "Pacer is popular."), mk("2", "P002", "Stridely is great.")], BRANDS, ps);
  assert.equal(m.find((b) => b.name === "Stridely")!.visibility.value, 0);
  assert.equal(m.find((b) => b.name === "Stridely")!.visibility.n, 1);
});

test("a project with no attributes never borrows another category's words", async () => {
  const { slotsFor, fillSlots } = await import("../prompts/prompt-set");
  const slots = slotsFor([{ name: "Trail running", keywords: ["trail running shoes", "waterproof trail shoes"] }]);
  for (let seed = 1; seed <= 20; seed++) {
    const ps = fillSlots(slots, { seed, market: "US-EN", attributes: [] });
    for (const p of ps) assert.doesNotMatch(p.text, /silk|georgette|chiffon|banarasi|linen|regular/i, p.text);
  }
});

test("recommended: a brand heading an entry is a pick; one named as an example is not (real answers)", async () => {
  const { analyzeAnswer } = await import("../analysis/answer-analysis");
  const brands: Brand[] = ["Hoka", "Salomon", "Brooks", "Altra"].map((name, i) => ({ name, domain: "", aliases: [], role: i ? "competitor" : "client" }));
  const pick = (answer: string, brand: string) => analyzeAnswer(answer, brands).find((b) => b.brand === brand)?.recommended;
  // Picks
  assert.equal(pick("1. **Salomon**\nGreat grip.", "Salomon"), true);
  assert.equal(pick("HOKA (Best for Max Cushion & Versatility)", "Hoka"), true);
  assert.equal(pick("1. The Gold Standard: Salomon", "Salomon"), true);
  assert.equal(pick('- **The "Gold Standard" All-Arounders:** Hoka Speedgoat (max cushion, great grip), Brooks Cascadia (durable, stable, classic fit).', "Brooks"), true);
  assert.equal(pick("- **Salomon:** Popular for technical terrain, quick-lace systems, and durability.", "Salomon"), true);
  // Mentions only
  assert.equal(pick("Here is a breakdown of buying from brand websites (like Hoka, Salomon, or Altra) versus marketplaces.", "Hoka"), false);
  assert.equal(pick("- **Dick's Sporting Goods:** Good selection of mainstream brands (Nike, Brooks, Hoka) with easy local returns.", "Brooks"), false);
  assert.equal(pick("- **Brands available:** Brooks, Salomon, Merrell, Columbia.", "Salomon"), false);
  assert.equal(pick("REI Co-op: Great for outdoor gear, and a massive selection of major trail brands like Hoka, Altra, and Salomon.", "Altra"), false);
  assert.equal(pick("- **Brand Sales:** Check the Sale tabs on brand websites like **Merrell**, **Salomon**, **Columbia**.", "Salomon"), false);
  assert.equal(pick("If you want a true technical brand (like Hoka, Altra, Brooks), REI is your best option.", "Altra"), false);
  // Negative entry stays a mention
  assert.equal(pick("3. Altra (The Fit is Great, but the Waterproofing Fails)\nAvoid it for wet runs.", "Altra"), false);
});

test("platforms: every platform is described; usage counts each free provider", async () => {
  const { PLATFORM_INFO } = await import("../platforms");
  const { PLATFORMS, MANUAL_PLATFORMS } = await import("../types");
  const { requestsPerCheck, freeTierFit } = await import("../projects/usage");
  for (const p of PLATFORMS) {
    const i = PLATFORM_INFO[p];
    assert.ok(i, p);
    assert.equal(i.how === "manual", MANUAL_PLATFORMS.includes(p), p);
    if (i.how === "live") assert.ok(i.provider && i.keyEnv, `${p} needs a provider and key`);
    else assert.ok(i.openUrl, `${p} needs a link to paste from`);
  }
  const all = [...PLATFORMS];
  const r = requestsPerCheck(10, all, 1);
  assert.deepEqual(r, { gemini: 10, serpapi: 40, groq: 10 }); // AIO 20 + AI Mode 10 + Copilot 10
  const fit = freeTierFit(10, all, "off", 1, { gemini: { limit: 20, period: "day" }, serpapi: { limit: 250, period: "month" } });
  assert.equal(fit.length, 2);
  assert.ok(fit.every((f) => f.ok));
});

test("cited pages: text, title, redirect and brands are read from the page itself", async () => {
  const { pageText, pageTitle, htmlRedirect, brandsOnPage, typeFromPage } = await import("../analysis/page-brands");
  const brands: Brand[] = [{ name: "Hoka", domain: "hoka.com", aliases: [], role: "client" }, { name: "Salomon", domain: "salomon.com", aliases: [], role: "competitor" }, { name: "Altra", domain: "altra.com", aliases: [], role: "competitor" }];
  const html = '<html><head><title>7 Best Trail Shoes &amp; Boots</title><script>var x = "Hoka";</script><style>.a{}</style></head><body><h1>Our picks</h1><p>The Salomon Speedcross wins.</p><!-- Altra --></body></html>';
  assert.equal(pageTitle(html), "7 Best Trail Shoes & Boots");
  const text = pageText(html);
  assert.ok(text.includes("Salomon Speedcross") && !text.includes("var x"));
  // Hoka is only inside a script and Altra only in a comment: neither is on the page.
  assert.deepEqual(brandsOnPage(text, brands), { featuresClient: false, competitors: ["Salomon"] });
  assert.equal(htmlRedirect('<meta http-equiv="refresh" content="0;url=https://example.com/a">'), "https://example.com/a");
  assert.equal(typeFromPage("https://x.com/guides/best-shoes", "7 Best Trail Shoes")?.type, "Editorial / Publisher");
  assert.equal(typeFromPage("https://x.com/shop/trail", "Trail shoes with free shipping")?.type, "Marketplace");
});

test("untracked brands: names listed with tracked brands are found; shops and plain words are not", async () => {
  const { untrackedBrands } = await import("../analytics/untracked-brands");
  const brands: Brand[] = [{ name: "Hoka", domain: "", aliases: [], role: "client" }, { name: "Salomon", domain: "", aliases: [], role: "competitor" }];
  const mk = (id: string, answer: string) => ({ id, promptId: id, platform: "Gemini" as const, repeatNo: 1, answer, brandsMentioned: [], clientMentioned: false, clientPosition: null, aioPresent: true, capture: "api" as const, citations: [] });
  const rs = [
    mk("a", "Popular picks include Salomon, Merrell Moab Speed, and New Balance. Choose wisely."),
    mk("b", "- **Hoka:** max cushion\n- **Merrell:** great value\n- **New Balance:** wide fit"),
    mk("c", "Shops like REI, Hoka, or Amazon carry them. Merrell and Salomon are solid."),
    mk("d", "Nothing about brands here."),
  ];
  const found = untrackedBrands(rs, brands);
  assert.deepEqual(found.map((f) => f.name), ["Merrell", "New Balance"]);
  assert.equal(found[0].answers, 3);
  assert.ok(found[0].listedWith.includes("Salomon"));
});

test("accuracy: the tool is scored against people; reviewer disagreements are left out", async () => {
  const { accuracy, toneOf } = await import("../review/accuracy");
  const brands: Brand[] = [{ name: "Hoka", domain: "", aliases: [], role: "client" }, { name: "Salomon", domain: "", aliases: [], role: "competitor" }];
  const r = { id: "r1", promptId: "P1", platform: "Gemini" as const, repeatNo: 1, answer: "x", brandsMentioned: ["Hoka"], clientMentioned: true, clientPosition: 1, aioPresent: true, capture: "api" as const,
    citations: [{ position: 1, url: "https://rei.com/a", domain: "rei.com", title: "t", sourceType: "Other" as const, pageType: "Other" as const, method: "rule" as const, confidence: 1, featuresClient: null, featuresCompetitors: [] }],
    brandInsights: [{ brand: "Hoka", rank: 1, recommended: true, sentiment: 0.6, evidence: "e", method: "rules" as const }] };
  const review = (reviewer: string, hokaRec: boolean) => ({ responseId: "r1", reviewer, at: "", brands: { Hoka: { named: true, recommended: hokaRec, tone: "positive" as const }, Salomon: { named: true, recommended: false, tone: "neutral" as const } }, sources: { "1": "Marketplace" as const } });
  const one = accuracy([r], [review("A", true)], brands);
  assert.equal(one.scores.detection.value, 0.5); // Hoka right, Salomon missed
  assert.equal(one.scores.recommended.value, 1);
  assert.equal(one.scores.tone.value, 1);
  assert.equal(one.scores.sourceType.value, 0);
  assert.equal(one.found.value, 0.5);
  assert.equal(one.agreement, null);
  assert.equal(one.misses.length, 2);
  // Two reviewers disagree on "recommended": that call is not scored.
  const two = accuracy([r], [review("A", true), review("B", false)], brands);
  assert.equal(two.scores.recommended.n, 0);
  assert.ok(two.agreement && two.agreement.value < 1);
  assert.equal(toneOf(0), "neutral");
  assert.equal(toneOf(-0.5), "negative");
});

test("page features: read from the page itself", async () => {
  const { pageFeatures } = await import("../analysis/page-features");
  const html = `<html><head><title>7 Best Trail Shoes of 2026</title><meta property="article:modified_time" content="2026-10-01T00:00:00Z"><meta name="author" content="A"></head><body><table><tr><td>a</td></tr><tr><td>b</td></tr><tr><td>c</td></tr><tr><td>d</td></tr></table></body></html>`;
  const text = "Hoka Speedgoat $155. Salomon Sense $140. Brooks Cascadia $130. Pros: grip. Cons: weight. Frequently asked questions";
  const brands: Brand[] = ["Hoka", "Salomon", "Brooks"].map((name, i) => ({ name, domain: "", aliases: [], role: i ? "competitor" : "client" }));
  const f = pageFeatures({ html, text, title: "7 Best Trail Shoes of 2026" }, brands, new Date("2026-12-08"));
  for (const k of ["listicle", "multiBrand", "prices", "prosCons", "comparison", "faq", "fresh", "author"]) assert.ok(f.includes(k as never), k);
  assert.ok(!f.includes("video") && !f.includes("longForm"));
  // A stated date older than a year is not fresh.
  assert.ok(!pageFeatures({ html: html.replace("2026-10-01", "2024-10-01"), text, title: "Guide" }, brands, new Date("2026-12-08")).includes("fresh"));
});

test("patterns, execution and projection: built from cited pages only", async () => {
  const { patterns, levelOf, patternGap } = await import("../analytics/patterns");
  const { blueprints } = await import("../plan/execution");
  const { projectionBase, project, expectedAt } = await import("../plan/projection");
  const brands: Brand[] = [{ name: "Hoka", domain: "hoka.com", aliases: [], role: "client" }, { name: "Salomon", domain: "salomon.com", aliases: [], role: "competitor" }];
  const cite = (n: number, features: string[] | undefined, client = false) => ({ position: 1, url: `https://mag.com/p${n}`, domain: "mag.com", title: `Page ${n}`, sourceType: "Editorial / Publisher" as const, pageType: "Listicle" as const, method: "rule" as const, confidence: 1, featuresClient: features ? client : null, featuresCompetitors: features ? ["Salomon"] : [], features });
  const ans = (id: string, hoka: boolean, citations: ReturnType<typeof cite>[]) => ({ id, promptId: "P1", platform: "Gemini" as const, repeatNo: 1, answer: "x", brandsMentioned: hoka ? ["Hoka"] : ["Salomon"], clientMentioned: hoka, clientPosition: hoka ? 1 : null, aioPresent: true, capture: "api" as const, citations });
  const rs = [
    ans("a", false, [cite(1, ["prices", "listicle"]), cite(2, ["prices"])]),
    ans("b", false, [cite(1, ["prices", "listicle"])]),
    ans("c", true, [cite(3, ["prices"], true)]),
    ans("d", false, [cite(4, undefined)]),
    ans("e", false, []),
  ];
  const prompts = [{ id: "P1", text: "best trail shoes", intent: "Commercial" as const, keyword: "trail shoes" }] as never;

  const [p] = patterns(rs);
  assert.equal(p.cited, 4);
  assert.equal(p.read, 3); // page 4 could not be read
  assert.equal(p.rows[0].feature, "prices");
  assert.equal(p.rows[0].share.value, 1);
  assert.equal(p.rows[0].level, "Hypothesis"); // 3 pages is too few to call a pattern
  assert.equal(levelOf(0.8, 10), "Strong pattern");
  assert.equal(levelOf(0.5, 10), "Emerging");
  assert.deepEqual(patternGap(p, ["prices"]).map((g) => g.client), ["Present"]);
  assert.deepEqual(patternGap(p, null), []);

  const [b] = blueprints(rs, prompts, brands);
  assert.deepEqual(b.targets.map((t) => t.url), ["mag.com/p1", "mag.com/p2"]); // competitor on it, client not
  assert.equal(b.withClient, 1);
  assert.deepEqual(b.targets[0].prompts, ["best trail shoes"]);

  const base = projectionBase(rs, prompts, brands);
  assert.equal(base.baseline, 0.2);
  assert.equal(base.unsourced, 1);
  // Answer "a" cites both target pages: it is counted once.
  const all = project(base, { "Editorial / Publisher": 2 }, 0.5);
  assert.equal(all.reachable, 2);
  assert.ok(Math.abs(all.projected - (0.2 + (2 / 5) * 0.5)) < 1e-9);
  assert.equal(project(base, {}, 0.5).projected, 0.2);
  assert.ok(all.low < all.projected && all.projected < all.high && all.high <= 1);
  assert.equal(all.path[0].expected, 0.2);
  assert.ok(Math.abs(all.path[6].expected - all.projected) < 1e-9);
  assert.ok(Math.abs(expectedAt({ baseline: 0.2, projected: 0.4 }, 30) - 0.24) < 1e-9);
  assert.equal(expectedAt({ baseline: 0.2, projected: 0.4 }, 999), 0.4);
});

test("compare platforms: same prompts side by side; too few prompts gives no verdict", async () => {
  const { comparePlatforms } = await import("../analytics/platform-compare");
  const brands: Brand[] = [{ name: "Hoka", domain: "", aliases: [], role: "client" }, { name: "Salomon", domain: "", aliases: [], role: "competitor" }];
  const ans = (promptId: string, platform: "Gemini" | "ChatGPT", names: string[]) => ({ id: `${promptId}-${platform}`, promptId, platform, repeatNo: 1, answer: "x", brandsMentioned: names, clientMentioned: names.includes("Hoka"), clientPosition: null, aioPresent: true, capture: "api" as const, citations: [],
    brandInsights: names.map((brand, i) => ({ brand, rank: i + 1, recommended: i === 0, sentiment: 0, evidence: "", method: "rules" as const })) });
  const prompts = Array.from({ length: 20 }, (_, i) => ({ id: `P${i}`, text: `q${i}`, intent: "Commercial" as const, keyword: "k" })) as never[];
  const same = prompts.flatMap((p: { id: string }) => [ans(p.id, "Gemini", ["Hoka", "Salomon"]), ans(p.id, "ChatGPT", ["Hoka", "Salomon"])]);
  const c = comparePlatforms(same, prompts, brands, "Gemini", "ChatGPT");
  assert.equal(c.prompts, 20);
  assert.equal(c.overlap, 1);
  assert.equal(c.verdict, "Same picture");
  // One side never names the client: a different picture.
  const diff = prompts.flatMap((p: { id: string }) => [ans(p.id, "Gemini", ["Hoka", "Salomon"]), ans(p.id, "ChatGPT", ["Salomon"])]);
  const d = comparePlatforms(diff, prompts, brands, "Gemini", "ChatGPT");
  assert.equal(d.sameClient.value, 0);
  assert.equal(d.overlap, 0.5);
  assert.equal(d.verdict, "Different picture");
  assert.ok(d.brands.find((b) => b.name === "Hoka")!.differs);
  assert.equal(comparePlatforms(same.slice(0, 10), prompts, brands, "Gemini", "ChatGPT").verdict, "Too few prompts to say");
});

test("diversity report works for project checks, which do not have exactly 5 keywords", async () => {
  const { diversityReport } = await import("../prompts/engine");
  const ps = generatePrompts(KW, AT, { version: "v2", seed: 3 });
  assert.equal(diversityReport(ps, ["trail shoes", "waterproof trail shoes"], []).overlapWithV1, 0);
  assert.equal(diversityReport(generatePrompts(KW, AT), KW, AT).overlapWithV1, 1);
});
