/**
 * URL normalization, hashing, SSRF validation, and domain matching for the shared crawler.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { normalizeUrl } from "@/domain/analytics/cited-pages";

export { normalizeUrl };

const PRIVATE_V4 = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

export function isPrivateIp(ip: string): boolean {
  return isIP(ip) === 4 ? PRIVATE_V4.test(ip) : /^(::1?$|f[cd]|fe80:|::ffff:)/i.test(ip);
}

/** Validate that a URL is public http(s) and does not resolve to a private/loopback/link-local IP. */
export async function validatePublicUrl(raw: string): Promise<URL | null> {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    return ips.length && !ips.some(isPrivateIp) ? u : null;
  } catch {
    return null;
  }
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hashNormalizedUrl(raw: string): { normalized: string; urlHash: string } {
  const normalized = normalizeUrl(raw);
  return { normalized, urlHash: sha256(normalized).slice(0, 32) };
}

export function sameDomainOrSubdomain(host: string, allowed: string[]): boolean {
  const h = host.toLowerCase().replace(/^www\./, "");
  return allowed.some((d) => {
    const clean = d.toLowerCase().replace(/^www\./, "");
    return h === clean || h.endsWith(`.${clean}`);
  });
}

const SKIP_EXTENSIONS = /\.(?:pdf|zip|gz|tar|png|jpe?g|gif|webp|svg|ico|mp4|mp3|wav|woff2?|ttf|eot|css|js|xml|json)$/i;

export function isCrawlablePageUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return false;
    if (SKIP_EXTENSIONS.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

