"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, Card, cx, inputCls } from "@/components/ui";
import { useResponses, useStore } from "@/client/store";
import { runView } from "@/domain/analytics/run-view";
import { buildActions } from "@/domain/analytics/actions";

type Slide =
  | { id: string; kind: "cover"; k: string; t: string; s: string }
  | { id: string; kind: "bars"; t: string; s: string; rows: [string, number, boolean][]; max: number; note?: string }
  | { id: string; kind: "table"; t: string; s: string; head: string[]; rows: (string | number)[][] }
  | { id: string; kind: "list"; t: string; s: string; items: string[] };

declare global {
  interface Window {
    PptxGenJS?: new () => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

const loadPptx = () =>
  new Promise<void>((ok, fail) => {
    if (window.PptxGenJS) return ok();
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js";
    s.onload = () => ok();
    s.onerror = () => fail(new Error("load"));
    document.head.appendChild(s);
  });

export default function PitchDeckPage() {
  const { id } = useParams<{ id: string }>();
  const { getRun } = useStore();
  const run = getRun(id)!;
  const rs = useResponses(run);
  const v = useMemo(() => runView(rs, run), [rs, run]);
  const acts = useMemo(() => buildActions(v), [v]);
  const clientName = run.setup.brands.find((b) => b.role === "client")?.name ?? "Client";
  const [client, setClient] = useState(clientName);
  const [by, setBy] = useState("Opositive · AI Search team");
  const [date, setDate] = useState("");
  const [edits, setEdits] = useState<Record<string, { t?: string; off?: boolean }>>({});
  const [status, setStatus] = useState("");
  const key = `ojas-deck-${run.id}`;
  useEffect(() => {
    setDate(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }));
    try {
      setEdits(JSON.parse(localStorage.getItem(key) || "{}"));
    } catch {}
  }, [key]);
  const saveEdits = (e: typeof edits) => {
    setEdits(e);
    try {
      localStorage.setItem(key, JSON.stringify(e));
    } catch {}
  };

  const topic = run.setup.keywords[0];
  const N = v.sourcedPlatforms.length;
  const top = v.groups[0];
  const me = v.brands.find((b) => b.isClient);
  const leader = v.brands.find((b) => !b.isClient);
  const platSorted = [...v.plat].sort((a, b) => b.rivals - a.rivals);
  const base: Slide[] = [
    { id: "cover", kind: "cover", k: `AI visibility audit · ${topic}`, t: `${client}: how AI answers ${topic} questions`, s: `${run.prompts.length} customer prompts × ${run.setup.platforms.length} AI platforms · ${date} · Prepared by ${by}` },
    { id: "stand", kind: "bars", t: "Where you stand today", s: `${client} is named in ${me?.rate ?? 0}% of AI answers.${leader ? ` ${leader.name} is named in ${leader.rate}%.` : ""}`, rows: v.brands.map((b) => [b.isClient ? client : b.name, b.rate, b.isClient]), max: Math.max(10, ...v.brands.map((b) => b.rate)) },
    { id: "plat", kind: "bars", t: "Platform by platform", s: platSorted[0] ? `${platSorted[0].platform} names a competitor in ${platSorted[0].rivals}% of answers and ${client} in ${platSorted[0].client}%.` : "", rows: platSorted.map((p) => [`${p.platform} (${client} ${p.client}%)`, p.rivals, false]), max: 100, note: "Share of answers naming at least one competitor" },
    { id: "sources", kind: "bars", t: "Where AI gets its answers", s: top ? `${top.name} supply ${top.share}% of all citations.` : "No source links in this check.", rows: v.groups.map((g) => [g.name, g.share, g === top]), max: Math.max(10, top?.share ?? 10) },
    { id: "top", kind: "table", t: `The biggest opportunity: ${top?.short.toLowerCase() ?? "sources"}`, s: top ? `${top.domains.length} ${top.short.toLowerCase()} sites, cited on ${top.platforms.length}/${N} platforms, feature ${client} ${top.clientCites} times.` : "", head: ["Website", "Citations", "Platforms", "Rivals featured"], rows: (top?.domains ?? []).slice(0, 6).map((d) => [d.domain, d.citations, `${d.platforms.length}/${N}`, d.rivals.join(", ") || "—"]) },
    { id: "gaps", kind: "table", t: "Questions you are losing", s: "On these customer questions, rivals are named and you are not.", head: ["Customer question", "Rival answers", "Your answers"], rows: v.gaps.slice(0, 6).map((g) => [g.prompt, `${g.rivals}/${g.answers}`, `${g.client}/${g.answers}`]) },
    { id: "plan", kind: "table", t: "Our 90-day plan", s: "Ordered by citation share × platform reach × your absence.", head: ["#", "Action", "Window", "Priority"], rows: acts.map((a, i) => [i + 1, a.title, a.window, a.priority]) },
    { id: "next", kind: "list", t: "Next steps", s: "What we will do in the first two weeks.", items: [top ? `Approve the ${top.short.toLowerCase()} target list (${top.domains.length} sites)` : "Approve the target list", `Brief the own-site pages on ${v.client.domain}`, acts[1] ? `Start: ${acts[1].title.toLowerCase()}` : "Start the second action", `Agree the success measure: AI answers naming ${client} on the ${run.prompts.length} tracked prompts`, "Re-run OJAS at day 90 and report the change"] },
  ];
  const deck = base.map((s) => ({ ...s, t: edits[s.id]?.t || s.t, on: !edits[s.id]?.off }));

  if (run.status !== "complete") return <p className="text-sm text-slate-600">The pitch deck appears when collection is complete.</p>;
  if (!v.answers) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  async function download() {
    setStatus("Building deck…");
    try {
      await loadPptx();
      const p = new window.PptxGenJS!();
      p.layout = "LAYOUT_WIDE";
      const R = "E31E24", C = "1A1A1A", GR = "6B7280", F = "Arial";
      // O+.io and OJAS marks, side by side in the top-right corner of every slide.
      const ojas = await fetch("/ojas-mark.png").then((r) => r.blob()).then((b) => new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(b); })).catch(() => "");
      const logos = (sl: any, dark: boolean) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        sl.addText([{ text: "O", options: { color: R, bold: true } }, { text: "+", options: { color: R, bold: true, superscript: true } }, { text: ".io", options: { color: dark ? "FFFFFF" : C, bold: true } }], { x: 10.15, y: 0.25, w: 1.4, h: 0.5, fontFace: F, fontSize: 22, align: "right" });
        sl.addShape(p.ShapeType.line, { x: 11.65, y: 0.3, w: 0, h: 0.4, line: { color: dark ? "4B5563" : "E5E7EB", width: 1 } });
        if (ojas) sl.addImage({ data: ojas, x: 11.8, y: 0.22, w: 0.55, h: 0.55 });
        sl.addText("OJAS", { x: 12.35, y: 0.25, w: 0.9, h: 0.5, fontFace: F, fontSize: 13, bold: true, color: dark ? "FFFFFF" : C });
      };
      deck.filter((s) => s.on).forEach((s, i) => {
        const sl = p.addSlide();
        if (s.kind === "cover") {
          sl.background = { color: C };
          sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 7.5, fill: { color: R }, line: { color: R } });
          sl.addText(s.k, { x: 0.8, y: 1.3, w: 11.5, h: 0.4, fontFace: F, fontSize: 14, color: "CBD5E1" });
          sl.addText(s.t, { x: 0.8, y: 1.9, w: 11.5, h: 2.4, fontFace: F, fontSize: 40, bold: true, color: "FFFFFF", valign: "top" });
          sl.addText(s.s, { x: 0.8, y: 5.6, w: 11.5, h: 0.5, fontFace: F, fontSize: 14, color: "CBD5E1" });
          sl.addShape(p.ShapeType.rect, { x: 0, y: 7.38, w: 13.33, h: 0.12, fill: { color: R }, line: { color: R } });
          logos(sl, true);
          return;
        }
        sl.background = { color: "FFFFFF" };
        logos(sl, false);
        sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 0.16, h: 1.1, fill: { color: R }, line: { color: R } });
        sl.addText(s.t, { x: 0.7, y: 0.4, w: 9.3, h: 0.7, fontFace: F, fontSize: 28, bold: true, color: C });
        sl.addText(s.s, { x: 0.7, y: 1.1, w: 12, h: 0.5, fontFace: F, fontSize: 15, bold: true, color: R });
        if (s.kind === "bars") {
          const h = Math.min(0.62, 4.6 / Math.max(1, s.rows.length));
          s.rows.forEach(([l, val, hl], j) => {
            const y = 1.95 + j * h;
            sl.addText(String(l), { x: 0.7, y, w: 3.6, h: h * 0.8, fontFace: F, fontSize: 13, color: C, valign: "middle" });
            sl.addShape(p.ShapeType.rect, { x: 4.4, y: y + h * 0.22, w: 7, h: h * 0.36, fill: { color: "FDECEC" }, line: { color: "FDECEC" } });
            sl.addShape(p.ShapeType.rect, { x: 4.4, y: y + h * 0.22, w: Math.max(0.05, (7 * val) / s.max), h: h * 0.36, fill: { color: hl ? R : "9CA3AF" }, line: { color: hl ? R : "9CA3AF" } });
            sl.addText(`${val}%`, { x: 11.5, y, w: 1.2, h: h * 0.8, fontFace: F, fontSize: 13, bold: true, color: C, valign: "middle" });
          });
          if (s.note) sl.addText(s.note, { x: 0.7, y: 6.55, w: 10, h: 0.3, fontFace: F, fontSize: 10, color: GR });
        }
        if (s.kind === "table" && s.rows.length) {
          const hdr = s.head.map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: C } } }));
          sl.addTable([hdr, ...s.rows.map((r) => r.map((c) => ({ text: String(c) })))], { x: 0.7, y: 1.85, w: 11.9, fontFace: F, fontSize: 12, color: C, border: { type: "solid", pt: 0.5, color: "E2E8F0" }, rowH: 0.5, autoPage: false });
        }
        if (s.kind === "list") sl.addText(s.items.map((t) => ({ text: t, options: { bullet: { type: "number" }, breakLine: true } })), { x: 0.7, y: 1.9, w: 11.5, h: 4.2, fontFace: F, fontSize: 18, color: C, paraSpaceAfter: 10, valign: "top" });
        sl.addText(`OJAS · ${client} · ${topic}`, { x: 0.7, y: 7.0, w: 9, h: 0.3, fontFace: F, fontSize: 9, color: GR });
        sl.addText(String(i + 1), { x: 12.2, y: 7.0, w: 0.6, h: 0.3, fontFace: F, fontSize: 9, color: GR, align: "right" });
      });
      await p.writeFile({ fileName: `${client} AI visibility pitch.pptx` });
      setStatus("Downloaded.");
    } catch {
      setStatus("Could not build the deck. Check your connection and try again.");
    }
  }

  const outline = () => navigator.clipboard.writeText(deck.filter((s) => s.on).map((s, i) => `${i + 1}. ${s.t}\n   ${s.s}`).join("\n")).then(() => setStatus("Outline copied."), () => setStatus("Copy blocked."));

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-xl font-bold">Client pitch deck</h2>
        <p className="text-sm text-slate-500">Built from this check&apos;s evidence. Click any slide title to rewrite it, switch slides on or off, then download as PowerPoint.</p>
      </div>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card className="grid min-w-0 gap-3.5 p-5 lg:sticky lg:top-6">
          <label className="block min-w-0 text-[13px] font-semibold">Client name<input className={inputCls + " mt-1.5 min-w-0"} value={client} onChange={(e) => setClient(e.target.value)} /></label>
          <label className="block min-w-0 text-[13px] font-semibold">Prepared by<input className={inputCls + " mt-1.5 min-w-0"} value={by} onChange={(e) => setBy(e.target.value)} /></label>
          <label className="block min-w-0 text-[13px] font-semibold">Presentation date<input className={inputCls + " mt-1.5 min-w-0"} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <div>
            <div className="mb-1 text-[13px] font-semibold">Slides to include</div>
            {deck.map((s) => (
              <label key={s.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm">
                <span className="min-w-0 truncate">{s.t}</span>
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-indigo-600" checked={s.on} onChange={(e) => saveEdits({ ...edits, [s.id]: { ...edits[s.id], off: !e.target.checked } })} />
              </label>
            ))}
          </div>
          <Button onClick={download} className="justify-center">Download .pptx</Button>
          <Button variant="secondary" onClick={outline} className="justify-center">Copy deck outline</Button>
          <div className="min-h-5 text-[13px] text-slate-500" role="status">{status}</div>
        </Card>
        <div className="grid min-w-0 gap-4">
          {deck.map((s, i) => (
            <div key={s.id} style={{ aspectRatio: "16 / 9", containerType: "inline-size" }}
              className={cx("relative w-full min-w-0 overflow-hidden rounded-lg shadow-sm ring-1 ring-slate-200", s.kind === "cover" ? "bg-[#1A1A1A] text-white" : "bg-white text-slate-900", !s.on && "opacity-35")}>
              <div className={cx("absolute left-0 top-0 bg-[#E31E24]", s.kind === "cover" ? "h-full w-[1.6cqw]" : "h-[9cqw] w-[1.2cqw]")} />
              <span className="absolute right-[1.6cqw] top-[1.4cqw] flex items-center gap-[0.9cqw] text-[2cqw] font-extrabold">
                <span><span className="text-[#E31E24]">O<sup>+</sup></span><span className={s.kind === "cover" ? "text-white" : "text-[#1A1A1A]"}>.io</span></span>
                <span className="h-[2.6cqw] w-px bg-slate-300" />
                <img src="/ojas-mark.png" alt="" className="h-[3.4cqw] w-[3.4cqw]" />
                <span className="text-[1.6cqw]">OJAS</span>
              </span>
              <span className="absolute bottom-[1.2cqw] right-[1.6cqw] text-[1.5cqw] text-slate-400">{i + 1}</span>
              <div className="absolute inset-0 px-[6cqw] pb-[4cqw] pt-[6cqw]">
                {s.kind === "cover" && <div className="text-[2.2cqw] font-semibold text-slate-400">{s.k}</div>}
                <div
                  contentEditable
                  suppressContentEditableWarning
                  spellCheck={false}
                  onBlur={(e) => saveEdits({ ...edits, [s.id]: { ...edits[s.id], t: e.currentTarget.textContent?.trim() } })}
                  className={cx("mb-[1.4cqw] mt-[1cqw] font-extrabold leading-tight outline-none focus:ring-2 focus:ring-indigo-300", s.kind === "cover" ? "mt-[9cqw] text-[5.6cqw]" : "text-[4.4cqw]")}
                >
                  {s.t}
                </div>
                <div className={cx("mb-[2.4cqw] text-[2.3cqw] font-semibold", s.kind === "cover" ? "font-normal text-slate-300" : "text-[#E31E24]")}>{s.s}</div>
                {s.kind === "bars" &&
                  s.rows.slice(0, 7).map(([l, val, hl]) => (
                    <div key={l} className="my-[0.9cqw] grid grid-cols-[24cqw_minmax(0,1fr)_8cqw] items-center gap-[1.6cqw] text-[2cqw]">
                      <span className="truncate">{l}</span>
                      <div className="h-[2.2cqw] overflow-hidden rounded bg-[#FDECEC]"><div className={cx("h-full", hl ? "bg-[#E31E24]" : "bg-slate-300")} style={{ width: `${(val / s.max) * 100}%` }} /></div>
                      <b>{val}%</b>
                    </div>
                  ))}
                {s.kind === "table" && (
                  <table className="w-full text-[1.9cqw]">
                    <thead><tr>{s.head.map((h) => <th key={h} className="border-b border-slate-200 p-[0.8cqw] text-left text-[1.7cqw] text-slate-500">{h}</th>)}</tr></thead>
                    <tbody>{s.rows.slice(0, 6).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border-b border-slate-100 p-[0.8cqw]">{c}</td>)}</tr>)}</tbody>
                  </table>
                )}
                {s.kind === "list" && <ol className="list-decimal pl-[3cqw] text-[2.2cqw]">{s.items.map((x) => <li key={x} className="my-[0.9cqw]">{x}</li>)}</ol>}
              </div>
              {s.kind !== "cover" && <div className="absolute bottom-[2.6cqw] left-[6cqw] right-[6cqw] text-[1.6cqw] text-slate-400">OJAS · {client} · {topic}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
