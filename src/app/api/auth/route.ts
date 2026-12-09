import { NextResponse } from "next/server";
import { authConfig, COOKIE, makeSession, sameText, SESSION_DAYS } from "@/server/auth/session";

export const dynamic = "force-dynamic";

/** Sign in with the shared team password. */
export async function POST(req: Request) {
  const auth = authConfig();
  if (!auth.enabled) return NextResponse.json({ ok: true, auth: false });
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  if (!password || !sameText(password, auth.password)) {
    await new Promise((r) => setTimeout(r, 500)); // slow down guessing
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await makeSession(auth.secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return res;
}

/** Sign out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
