/** Shared error mapping so every route answers the same way. */
import { NextResponse } from "next/server";
import { ValidationError } from "@/server/services/run-service";
import { NotFound } from "@/server/storage";

export async function handle<T>(fn: () => Promise<T>) {
  try {
    return NextResponse.json(await fn());
  } catch (e) {
    if (e instanceof NotFound) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    // A short, cleaned reason so the page can say what broke (no connection strings or keys).
    const why = String((e as Error)?.message ?? e)
      .replace(/\b\w+:\/\/\S+/g, "[url]")
      .replace(/\b(gsk|sk|AIza)[\w-]{8,}/g, "[key]")
      .slice(0, 200);
    return NextResponse.json({ error: `Server error: ${why}` }, { status: 500 });
  }
}
export type IdCtx = { params: Promise<{ id: string }> };
