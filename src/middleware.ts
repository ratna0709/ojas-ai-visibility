/** Requires the team login on every page and API route when login is configured. */
import { NextResponse, type NextRequest } from "next/server";
import { authConfig, COOKIE, validSession } from "@/server/auth/session";

// The cron route checks its own secret.
const OPEN = ["/login", "/api/auth", "/api/cron", "/ojas-logo.png", "/ojas-mark.png"];

export async function middleware(req: NextRequest) {
  const auth = authConfig();
  if (!auth.enabled) {
    // A public address with no login would let anyone spend the free quotas.
    if (process.env.VERCEL) return new NextResponse("Prompt Radar is not open yet: set PROMPT_RADAR_PASSWORD and PROMPT_RADAR_SESSION_SECRET in the Vercel project settings, then redeploy.", { status: 503 });
    return NextResponse.next();
  }
  const { pathname, search } = req.nextUrl;
  if (OPEN.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (await validSession(req.cookies.get(COOKIE)?.value, auth.secret)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's own static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
