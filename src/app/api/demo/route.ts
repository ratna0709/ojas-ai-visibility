import { resetDemo } from "@/server/storage";
import { handle } from "../_http";

export const dynamic = "force-dynamic";

export const POST = () =>
  handle(async () => {
    resetDemo();
    return { ok: true };
  });
