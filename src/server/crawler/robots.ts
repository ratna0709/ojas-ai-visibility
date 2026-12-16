/**
 * Polite, zero-dependency robots.txt fetcher and per-origin cache.
 */
import { validatePublicUrl } from "./url-utils";

export const CRAWLER_UA = "OJAS-Bot/1.0 (+https://ojas.ai-visibility)";

interface Rule {
  allow: boolean;
  pattern: string;
}

interface CachedRobots {
  at: number;
  rules: Rule[];
}

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, CachedRobots>();

function parseRobotsTxt(text: string, userAgent: string): Rule[] {
  const uaToken = userAgent.split("/")[0].toLowerCase();
  const blocks: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        blocks.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if (current && (key === "disallow" || key === "allow")) {
      if (val) current.rules.push({ allow: key === "allow", pattern: val });
    }
  }

  const specific = blocks.filter((b) => b.agents.some((a) => uaToken.includes(a) && a !== "*"));
  const wildcard = blocks.filter((b) => b.agents.includes("*"));
  const chosen = specific.length ? specific : wildcard;
  return chosen.flatMap((b) => b.rules);
}

function matchPath(pathAndQuery: string, pattern: string): boolean {
  const anchoredEnd = pattern.endsWith("$");
  const body = anchoredEnd ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  const re = new RegExp(`^${escaped}${anchoredEnd ? "$" : ""}`);
  return re.test(pathAndQuery);
}

function evaluateRules(rules: Rule[], pathAndQuery: string): boolean {
  if (!rules.length) return true;
  let best: Rule | null = null;
  for (const r of rules) {
    if (matchPath(pathAndQuery, r.pattern)) {
      if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) {
        best = r;
      }
    }
  }
  return best ? best.allow : true;
}

export async function isAllowedByRobots(rawUrl: string, userAgent = CRAWLER_UA): Promise<boolean> {
  const u = await validatePublicUrl(rawUrl);
  if (!u) return false;
  const origin = u.origin;
  const pathAndQuery = `${u.pathname}${u.search}`;
  const hit = cache.get(origin);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return evaluateRules(hit.rules, pathAndQuery);
  }

  let rules: Rule[] = [];
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      signal: AbortSignal.timeout(4000),
      headers: { "user-agent": userAgent, accept: "text/plain" },
    });
    if (res.ok) {
      rules = parseRobotsTxt((await res.text()).slice(0, 200_000), userAgent);
    }
  } catch {
    // Missing or unreachable robots.txt defaults to allowed.
  }

  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(origin, { at: Date.now(), rules });
  return evaluateRules(rules, pathAndQuery);
}
