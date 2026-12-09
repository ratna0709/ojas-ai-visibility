/**
 * Opens the pages AI answers cite: follows redirect links (Google's "goto" links) to the
 * real page, reads its title and text, and reports which tracked brands it names. Free:
 * plain web requests, no API. Polite and safe: one fetch per page per day, a short timeout,
 * a size cap, a few pages at a time, and never a private or local address.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { htmlRedirect, pageText, pageTitle } from "@/domain/analysis/page-brands";

export interface PageInfo {
  /** The page actually reached, after redirects. */
  url: string;
  title: string;
  text: string;
  html: string;
  /** False when the site refused or the page has no readable text (the address is still resolved). */
  readable: boolean;
}

const TIMEOUT_MS = Number(process.env.PAGE_CHECK_TIMEOUT_MS ?? 8000);
const MAX_BYTES = 1_500_000;
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 1500;
const MAX_ACTIVE = 4;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const cache = new Map<string, { at: number; page: Promise<PageInfo | null> }>();
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_ACTIVE) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const PRIVATE_V4 = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const privateIp = (ip: string) => (isIP(ip) === 4 ? PRIVATE_V4.test(ip) : /^(::1?$|f[cd]|fe80:|::ffff:)/i.test(ip));

/** Only public http(s) addresses: cited URLs come from AI answers and pasted text. */
async function publicUrl(raw: string): Promise<URL | null> {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    return ips.length && !ips.some(privateIp) ? u : null;
  } catch {
    return null;
  }
}

const unread = (u: URL): PageInfo => ({ url: u.toString(), title: "", text: "", html: "", readable: false });

async function fetchPage(raw: string): Promise<PageInfo | null> {
  let url = raw;
  // Follow redirects by hand (max 5), so every hop is checked to be a public address.
  for (let hop = 0; hop < 6; hop++) {
    const u = await publicUrl(url);
    if (!u) return null;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(u, { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en" } });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (next) {
        url = new URL(next, u).toString();
        continue;
      }
      if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "")) return hop ? unread(u) : null;
      // Read at most MAX_BYTES.
      const reader = res.body?.getReader();
      if (!reader) return hop ? unread(u) : null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      reader.cancel().catch(() => {});
      const html = Buffer.concat(chunks).toString("utf8");
      const hop2 = htmlRedirect(html);
      if (hop2 && hop < 5) {
        url = new URL(hop2, u).toString();
        continue;
      }
      const text = pageText(html);
      // A page with almost no text is a script-only shell: nothing to judge brands from.
      return { url: u.toString(), title: pageTitle(html), text, html, readable: text.length >= 200 };
    } catch {
      return hop ? unread(u) : null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** The page behind a cited URL, or null when it cannot be read (blocked, not HTML, too slow). */
export function checkPage(url: string): Promise<PageInfo | null> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.page;
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
  const page = slot(() => fetchPage(url));
  cache.set(url, { at: Date.now(), page });
  return page;
}
