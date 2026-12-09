/**
 * Team login: one shared password (PROMPT_RADAR_PASSWORD) and a signed session cookie
 * (HMAC-SHA256 with PROMPT_RADAR_SESSION_SECRET). Web Crypto only, so it runs in the
 * middleware (edge) and in route handlers alike. Off when either setting is missing.
 */
export const COOKIE = "pr_session";
export const SESSION_DAYS = 7;

const enc = new TextEncoder();

export function authConfig() {
  const password = process.env.PROMPT_RADAR_PASSWORD;
  const secret = process.env.PROMPT_RADAR_SESSION_SECRET;
  return { enabled: !!password && !!secret, password: password ?? "", secret: secret ?? "" };
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison, so response timing does not leak how much of a value matched. */
export function sameText(a: string, b: string) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function makeSession(secret: string, now = Date.now()) {
  const exp = String(now + SESSION_DAYS * 24 * 60 * 60 * 1000);
  return `${exp}.${await hmac(secret, exp)}`;
}

export async function validSession(value: string | undefined, secret: string, now = Date.now()) {
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return sameText(sig, await hmac(secret, exp));
}
