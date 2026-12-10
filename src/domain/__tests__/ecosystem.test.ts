import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, cleanPalette, ecoStatus, generateEcosystem, genericPalette, PATTERNS, qaPass } from "../prompts/ecosystem";

const INPUT = { keyword: "saree", market: "India-EN", excluded: ["Garden Vareli", "gardenvareli"], competitors: ["Taneira", "Nalli"] };
const PAL = cleanPalette(
  {
    core: "saree",
    verb: "drape",
    values: {
      nounVariants: ["silk saree", "cotton saree", "Banarasi saree", "linen saree", "handloom saree", "organza saree"],
      usp: ["lightweight", "handwoven", "pre-draped", "breathable", "designer"],
      material: ["silk", "pure cotton", "linen", "chiffon", "georgette"],
      style: ["Banarasi", "Kanjeevaram", "Paithani", "Bandhani"],
      colour: ["red", "maroon", "pastel"],
      label: ["Silk Mark certified", "GI-tagged", "pure zari", "Garden Vareli exclusive"],
      audience: ["brides", "working women", "college girls"],
      fit: ["a petite frame", "plus-size women", "a dusky skin tone"],
      occasion: ["a wedding", "Diwali", "Durga Puja", "office wear"],
      location: ["in India", "from Varanasi", "at home"],
      pack: ["with blouse piece", "in a gift box"],
      price: ["under ₹1,000", "under ₹3,000", "above ₹5,000"],
    },
  },
  INPUT,
  "ai",
);

test("ecosystem: 25 prompts, 5 per intent, in template order, all pass QA (R1-R7)", () => {
  const rows = generateEcosystem(INPUT, PAL, 7);
  assert.equal(rows.length, 25);
  assert.deepEqual(rows.map((r) => r.patternId), PATTERNS.map((p) => p.id));
  for (const r of rows) assert.ok(qaPass(r.qa), `${r.patternId}: ${r.text} ${JSON.stringify(r.qa)}`);
  const st = ecoStatus(rows, PAL);
  assert.ok(st.ready, st.issues.join("; "));
});

test("ecosystem: same seed same prompts; brands only where allowed", () => {
  assert.deepEqual(generateEcosystem(INPUT, PAL, 3), generateEcosystem(INPUT, PAL, 3));
  assert.ok(!PAL.values.label.some((v) => /garden vareli/i.test(v)), "client brand removed from palette");
  const rows = generateEcosystem(INPUT, PAL, 3);
  assert.ok(rows.find((r) => r.patternId === "CMP-04")!.text.includes("Taneira"));
  assert.ok(rows.filter((r) => r.patternId !== "CMP-04").every((r) => !/Taneira|Nalli/.test(r.text)));
});

test("ecosystem QA flags edits that break the rules", () => {
  const rows = generateEcosystem(INPUT, PAL, 3);
  const edited = rows.map((r, i) => (i === 0 ? { ...r, text: "Is Garden Vareli good for a silk saree wedding?" } : i === 1 ? { ...r, text: "Best Nalli sarees for a wedding in India" } : i === 2 ? { ...r, text: rows[3].text } : r));
  const q = checkRows(edited, INPUT, PAL);
  assert.equal(q[0].qa!.brandFree, false);
  assert.equal(q[1].qa!.competitorRule, false);
  assert.equal(q[2].qa!.unique, false);
});

test("generic palette works for any keyword", () => {
  const input = { ...INPUT, keyword: "water bottle" };
  const rows = generateEcosystem(input, genericPalette(input), 5);
  assert.equal(rows.length, 25);
  assert.ok(rows.every((r) => r.qa.keywordPresent && r.qa.brandFree));
  // A generic list is never approved as-is: the sheet asks for a keyword-specific palette.
  assert.equal(ecoStatus(rows, genericPalette(input)).ready, false);
});

test("fresh wording each check: same 25 slots, different words, still READY", async () => {
  const { freshEcosystem, ecoStatus: st } = await import("../prompts/ecosystem");
  const first = freshEcosystem(INPUT, PAL, 100);
  const second = freshEcosystem(INPUT, PAL, 200, first.rows.map((r) => r.text));
  assert.deepEqual(second.rows.map((r) => r.slotId), first.rows.map((r) => r.slotId));
  assert.ok(st(second.rows, PAL).ready);
  const same = second.rows.filter((r, i) => r.text === first.rows[i].text).length;
  assert.ok(same <= 5, `${same} prompts unchanged`);
});
