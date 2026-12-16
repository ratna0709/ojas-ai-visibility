/**
 * Zero-dependency full-content HTML extractor.
 * Extracts actual page prose, markdown, headings/sections, FAQs, tables, lists,
 * entities, topics, internal links, pagination links, and metadata.
 */
import type { ExtractedPage, PageFaq, PageMetadata, PageSection, PageTable } from "@/domain/crawler/types";
import { domainOf } from "@/domain/classification/classify";
import { hashNormalizedUrl, isCrawlablePageUrl, sha256 } from "./url-utils";

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "--",
};

function decodeEntities(s: string): string {
  return s.replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash);/gi, (m) => ENTITIES[m.toLowerCase()] ?? m).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function attrOf(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim() : undefined;
}

function stripBoilerplate(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

function extractJsonLd(html: string): { schemaTypes: string[]; faqs: PageFaq[]; author?: string; publishedAt?: string; modifiedAt?: string } {
  const schemaTypes = new Set<string>();
  const faqs: PageFaq[] = [];
  let author: string | undefined;
  let publishedAt: string | undefined;
  let modifiedAt: string | undefined;

  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    const t = obj["@type"];
    if (typeof t === "string") schemaTypes.add(t);
    else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && schemaTypes.add(x));

    if (t === "FAQPage" && Array.isArray(obj.mainEntity)) {
      for (const q of obj.mainEntity as Record<string, unknown>[]) {
        const question = typeof q.name === "string" ? stripTags(q.name) : "";
        const acc = q.acceptedAnswer as Record<string, unknown> | undefined;
        const answer = typeof acc?.text === "string" ? stripTags(acc.text) : "";
        if (question && answer) faqs.push({ question, answer, source: "schema" });
      }
    }
    if (!author && obj.author) {
      if (typeof obj.author === "string") author = obj.author;
      else if (typeof (obj.author as Record<string, unknown>).name === "string") author = String((obj.author as Record<string, unknown>).name);
    }
    if (!publishedAt && typeof obj.datePublished === "string") publishedAt = obj.datePublished;
    if (!modifiedAt && typeof obj.dateModified === "string") modifiedAt = obj.dateModified;
    if (obj["@graph"]) visit(obj["@graph"]);
  };

  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1]));
    } catch {
      /* ignore malformed JSON-LD */
    }
  }

  return { schemaTypes: [...schemaTypes], faqs, author, publishedAt, modifiedAt };
}

function extractSections(cleanHtml: string): PageSection[] {
  const sections: PageSection[] = [];
  let current: PageSection | null = null;
  for (const m of cleanHtml.matchAll(/<(h[1-4]|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const tag = m[1].toLowerCase();
    const text = stripTags(m[2]);
    if (!text) continue;
    if (tag.startsWith("h")) {
      if (current) sections.push(current);
      current = { level: Number(tag[1]) as 1 | 2 | 3 | 4, heading: text, paragraphs: [] };
    } else if (tag === "p" && text.length >= 20) {
      if (!current) current = { level: 1, heading: "Introduction", paragraphs: [] };
      if (current.paragraphs.length < 15) current.paragraphs.push(text);
    }
  }
  if (current) sections.push(current);
  return sections.slice(0, 60);
}

function extractDomFaqs(cleanHtml: string, existing: PageFaq[]): PageFaq[] {
  const seen = new Set(existing.map((f) => f.question.toLowerCase()));
  const out = [...existing];
  for (const m of cleanHtml.matchAll(/<(h[2-4]|summary|dt)\b[^>]*>([\s\S]*?)<\/\1>\s*<(p|div|dd)\b[^>]*>([\s\S]*?)<\/\3>/gi)) {
    const q = stripTags(m[2]);
    const a = stripTags(m[4]);
    if (!q.endsWith("?") || q.length < 10 || q.length > 220 || a.length < 15) continue;
    if (seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push({ question: q, answer: a.slice(0, 1000), source: "dom" });
  }
  return out.slice(0, 40);
}

function extractTables(cleanHtml: string): PageTable[] {
  const tables: PageTable[] = [];
  for (const tbl of cleanHtml.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const body = tbl[1];
    const capMatch = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(body);
    const caption = capMatch ? stripTags(capMatch[1]) : undefined;
    const headers: string[] = [];
    const rows: string[][] = [];

    for (const tr of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells: string[] = [];
      let isHeaderRow = true;
      for (const cell of tr[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
        if (cell[1].toLowerCase() !== "th") isHeaderRow = false;
        cells.push(stripTags(cell[2]));
      }
      if (!cells.some(Boolean)) continue;
      if (headers.length === 0 && isHeaderRow) headers.push(...cells);
      else rows.push(cells);
    }

    if (headers.length || rows.length >= 2) {
      tables.push({ caption, headers, rows: rows.slice(0, 30) });
    }
  }
  return tables.slice(0, 15);
}

function extractLists(cleanHtml: string): string[][] {
  const lists: string[][] = [];
  for (const lst of cleanHtml.matchAll(/<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const items: string[] = [];
    for (const li of lst[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
      const t = stripTags(li[1]);
      if (t.length >= 3 && t.length <= 300) items.push(t);
    }
    if (items.length >= 2) lists.push(items.slice(0, 25));
  }
  return lists.slice(0, 20);
}

function toMarkdown(sections: PageSection[], faqs: PageFaq[], tables: PageTable[], lists: string[][], fallbackText: string): string {
  const parts: string[] = [];
  for (const s of sections) {
    parts.push(`${"#".repeat(s.level)} ${s.heading}`);
    for (const p of s.paragraphs) parts.push(p);
  }
  for (const t of tables) {
    if (t.headers.length) {
      parts.push(`| ${t.headers.join(" | ")} |`);
      parts.push(`| ${t.headers.map(() => "---").join(" | ")} |`);
    }
    for (const r of t.rows.slice(0, 15)) parts.push(`| ${r.join(" | ")} |`);
  }
  for (const l of lists.slice(0, 6)) {
    for (const item of l) parts.push(`- ${item}`);
  }
  if (faqs.length) {
    parts.push("## FAQs");
    for (const f of faqs) parts.push(`### ${f.question}\n${f.answer}`);
  }
  return (parts.join("\n\n") || fallbackText).slice(0, 120_000);
}

function extractEntitiesAndTopics(title: string, sections: PageSection[], fullText: string): { entities: string[]; topics: string[] } {
  const topics = sections
    .filter((s) => s.level <= 2 && s.heading !== "Introduction")
    .map((s) => s.heading)
    .slice(0, 15);

  const entityMatches = fullText.match(/\b[A-Z][a-zA-Z0-9&.-]{2,}(?:\s+[A-Z][a-zA-Z0-9&.-]{2,}){0,2}\b/g) ?? [];
  const counts = new Map<string, number>();
  for (const m of entityMatches) {
    if (/^(The|This|That|These|Those|When|Where|What|Which|How|Why|And|For|With|From|Your|Our|Here)$/.test(m)) continue;
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const entities = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name]) => name);

  if (!topics.length && title) topics.push(title);
  return { entities, topics };
}

export function extractLinksFromHtml(html: string, baseUrl: string): { internalLinks: string[]; paginationLinks: string[] } {
  const base = new URL(baseUrl);
  const baseHost = base.hostname.toLowerCase().replace(/^www\./, "");
  const internal = new Set<string>();
  const pagination = new Set<string>();

  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attrOf(m[0], "rel") ?? "").toLowerCase();
    const href = attrOf(m[0], "href");
    if (rel === "next" && href) {
      try {
        const abs = new URL(href, base).toString();
        if (isCrawlablePageUrl(abs)) pagination.add(abs);
      } catch {}
    }
  }

  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = m[1];
    const href = attrOf(attrs, "href");
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
    try {
      const abs = new URL(href, base);
      abs.hash = "";
      const host = abs.hostname.toLowerCase().replace(/^www\./, "");
      if ((host === baseHost || host.endsWith(`.${baseHost}`)) && isCrawlablePageUrl(abs.toString())) {
        const rel = (attrOf(attrs, "rel") ?? "").toLowerCase();
        const text = stripTags(m[2]).toLowerCase();
        if (rel.includes("next") || /^(next|older|more|page\s*\d+|\d+)$/.test(text) || /[?&](?:page|p)=\d+/i.test(abs.search)) {
          pagination.add(abs.toString());
        } else {
          internal.add(abs.toString());
        }
      }
    } catch {}
  }

  return { internalLinks: [...internal].slice(0, 200), paginationLinks: [...pagination].slice(0, 20) };
}

function metaContent(html: string, key: string): string | undefined {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = (attrOf(m[0], "name") ?? attrOf(m[0], "property") ?? "").toLowerCase();
    if (name === key.toLowerCase()) {
      const c = attrOf(m[0], "content");
      if (c) return c;
    }
  }
  return undefined;
}

export function extractPageContent(opts: {
  html: string;
  url: string;
  scopeKey: string;
  isPublicCitation: boolean;
  extractor: "crawl4ai" | "node";
  overrideMarkdown?: string;
  overrideTitle?: string;
}): ExtractedPage {
  const { html, url, scopeKey, isPublicCitation, extractor, overrideMarkdown, overrideTitle } = opts;
  const { normalized, urlHash } = hashNormalizedUrl(url);
  const domain = domainOf(url);

  const ld = extractJsonLd(html);
  const cleanHtml = stripBoilerplate(html);
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(cleanHtml);
  const title = stripTags(overrideTitle || titleMatch?.[1] || metaContent(html, "og:title") || h1Match?.[1] || normalized);

  const mainMatch = /<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(cleanHtml);
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(cleanHtml);
  const contentHtml = mainMatch?.[2] ?? bodyMatch?.[1] ?? cleanHtml;

  const fullText = stripTags(contentHtml.replace(/<(nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")).slice(0, 150_000);
  const sections = extractSections(contentHtml);
  const faqs = extractDomFaqs(contentHtml, ld.faqs);
  const tables = extractTables(contentHtml);
  const lists = extractLists(contentHtml);
  const markdown = overrideMarkdown?.trim() || toMarkdown(sections, faqs, tables, lists, fullText);
  const { entities, topics } = extractEntitiesAndTopics(title, sections, fullText);
  const { internalLinks, paginationLinks } = extractLinksFromHtml(html, url);
  const allLinks = [...new Set([...paginationLinks, ...internalLinks])];

  const htmlTag = /<html\b([^>]*)>/i.exec(html);
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)].find((m) => (attrOf(m[0], "rel") ?? "").toLowerCase() === "canonical");
  const wordCount = fullText ? fullText.split(/\s+/).length : 0;

  const metadata: PageMetadata = {
    description: metaContent(html, "description") ?? metaContent(html, "og:description"),
    canonicalUrl: canonicalTag ? attrOf(canonicalTag[0], "href") : undefined,
    language: htmlTag ? attrOf(htmlTag[1], "lang") : undefined,
    publishedAt: ld.publishedAt ?? metaContent(html, "article:published_time"),
    modifiedAt: ld.modifiedAt ?? metaContent(html, "article:modified_time") ?? metaContent(html, "og:updated_time"),
    author: ld.author ?? metaContent(html, "author"),
    schemaTypes: ld.schemaTypes,
    ogType: metaContent(html, "og:type"),
    wordCount,
    imageCount: (html.match(/<img\b/gi) ?? []).length,
    hasVideo: /<video\b|youtube\.com\/embed|player\.vimeo\.com/i.test(html),
  };

  return {
    scopeKey,
    urlHash,
    url,
    normalizedUrl: normalized,
    domain,
    contentHash: sha256(fullText || html),
    isPublicCitation,
    title,
    fullText,
    markdown,
    metadata,
    sections,
    faqs,
    tables,
    lists,
    entities,
    topics,
    internalLinks: allLinks,
    extractor,
    needsJs: fullText.length < 200,
    fetchedAt: new Date().toISOString(),
  };
}
