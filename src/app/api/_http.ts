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
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
export type IdCtx = { params: Promise<{ id: string }> };
