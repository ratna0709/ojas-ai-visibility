import { DOMAIN_DICTIONARY } from "@/domain/classification/classify";
import { answered, brandRates, opportunities, sourceStats, topDomains } from "@/domain/analytics/analytics";
import { brandMetrics, insightsOf } from "@/domain/analytics/brand-metrics";
import { citedPages } from "@/domain/analytics/cited-pages";
import type { Response, Run } from "@/domain/types";

export async function exportWorkbook(run: Run, rs: Response[], findings: string[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Prompt Radar";
  const note = run.isDemo ? "DEMO DATA: illustrative, not real measurements" : "";
  const pm = new Map(run.prompts.map((p) => [p.id, p]));

  const add = (name: string, columns: string[], rows: (string | number | boolean | null)[][]) => {
    const ws = wb.addWorksheet(name);
    if (note) ws.addRow([note]).font = { bold: true, color: { argb: "FFB45309" } };
    const h = ws.addRow(columns);
    h.font = { bold: true };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c) => (c.width = 22));
  };

  add("Keyword Input", ["Field", "Value"], [
    ["Research", run.setup.name],
    ["Keywords", run.setup.keywords.join(", ")],
    ["Attributes", run.setup.attributes.join(", ")],
    ["Market", run.setup.market],
    ["Platforms", run.setup.platforms.join(", ")],
    ...run.setup.brands.map((b) => [b.role === "client" ? "Client" : "Competitor", `${b.name} (${b.domain})`]),
  ]);
  add("Prompt Ecosystem", ["ID", "Intent", "Keyword", "Pattern", "Prompt"], run.prompts.map((p) => [p.id, p.intent, p.keyword, p.patternNo, p.text]));
  add(
    "Response Log",
    ["Response", "Prompt", "Intent", "Platform", "Repeat", "Capture", "AIO shown", "Brands mentioned", "Client mentioned", "Client position", "Citations", "Answer"],
    rs.map((r) => [r.id, pm.get(r.promptId)?.text ?? "", pm.get(r.promptId)?.intent ?? "", r.platform, r.repeatNo, r.capture, r.aioPresent, r.brandsMentioned.join(", "), r.clientMentioned, r.clientPosition, r.citations.length, r.answer]),
  );
  add(
    "Citation Log",
    ["Response", "Platform", "Position", "URL", "Domain", "Source type", "Page type", "Method", "Confidence", "Client on page", "Competitors on page"],
    answered(rs).flatMap((r) => r.citations.map((c) => [r.id, r.platform, c.position, c.url, c.domain, c.sourceType, c.pageType, c.method, c.confidence, c.featuresClient, c.featuresCompetitors.join(", ")])),
  );
  add("Domain Dictionary", ["Domain", "Source type"], Object.entries(DOMAIN_DICTIONARY));
  add(
    "Source Analysis",
    ["Source type", "Citations", "Citation Share", "Answers with type", "Presence Rate"],
    sourceStats(rs).stats.map((s) => [s.type, s.citations, +(s.share * 100).toFixed(1), s.answersWith, +(s.presence * 100).toFixed(1)]),
  );
  add(
    "Cited Pages",
    ["URL", "Title", "Domain", "Source type", "Answers citing", "Share of answers %", "Times cited", "Avg position", "Platforms", "Intents", "Client on page", "Competitors on page", "Brands named alongside", "Competitor, not client"],
    citedPages(rs, run.prompts, run.setup.brands).map((p) => [p.url, p.title, p.domain, p.sourceType, p.answers, +(p.share * 100).toFixed(1), p.citations, p.avgPosition, p.platforms.join(", "), p.intents.join(", "), p.featuresClient, p.competitors.join(", "), p.namedAlongside.join(", "), p.gap]),
  );
  add("Top Domains", ["Domain", "Source type", "Citations"], topDomains(rs, 50).map((d) => [d.domain, d.type, d.count]));
  const client = run.setup.brands.find((b) => b.role === "client")!;
  add(
    "Brand vs Competitor",
    ["Brand", "Mention rate %", "Citation rate %", "Mentions", "Answers citing"],
    brandRates(rs, run.setup.brands.map((b) => b.name), client.domain, Object.fromEntries(run.setup.brands.map((b) => [b.name, b.domain]))).map((b) => [b.name, +(b.mentionRate * 100).toFixed(1), +(b.citationRate * 100).toFixed(1), b.mentions, b.cites]),
  );
  const r1 = (x: number) => +(x * 100).toFixed(1);
  add(
    "Brand Scorecard",
    ["Brand", "Visibility %", "Low %", "High %", "Answers", "Avg position", "Share of voice %", "Recommended when named %", "Net sentiment", "Sentiment low", "Sentiment high", "Consistency %"],
    brandMetrics(rs, run.setup.brands, run.prompts).map((b) => [
      b.name, r1(b.visibility.value), r1(b.visibility.low), r1(b.visibility.high), b.visibility.n,
      b.avgPosition ? +b.avgPosition.value.toFixed(2) : null, r1(b.shareOfVoice),
      b.mentions ? r1(b.recommendationRate.value) : null,
      b.netSentiment?.value ?? null, b.netSentiment?.low ?? null, b.netSentiment?.high ?? null,
      b.consistency ? r1(b.consistency.value) : null,
    ]),
  );
  add(
    "Brand Mentions",
    ["Response", "Platform", "Brand", "Rank", "Recommended", "Sentiment", "Method", "Evidence"],
    answered(rs).flatMap((r) => insightsOf(r, run.setup.brands).map((i) => [r.id, r.platform, i.brand, i.rank, i.recommended, i.sentiment, i.method, i.evidence])),
  );
  add(
    "Opportunity Board",
    ["Rank", "Intent", "Source type", "Score", "Citation Share %", "Intent value", "Gap", "Ease", "Confidence", "Robust", "Action"],
    opportunities(rs, run.prompts, run.setup.platforms).map((o, i) => [i + 1, o.intent, o.type, +(o.score * 100).toFixed(2), +(o.share * 100).toFixed(1), o.intentValue, +o.gap.toFixed(2), o.ease, o.confidence, o.robust, o.action]),
  );
  add("Executive Summary", ["Finding"], findings.map((f) => [f]));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `prompt-radar-${run.id}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
