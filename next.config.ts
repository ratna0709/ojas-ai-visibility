import type { NextConfig } from "next";

/** True when a package can be loaded here (installed in node_modules). */
function installed(name: string) {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

const nextConfig: NextConfig = {
  // Loaded at runtime only when AI is on (see server/services), so the app still builds without them.
  serverExternalPackages: ["@anthropic-ai/sdk", "zod", "pg"],
  // `pg` is listed in package.json, so hosts that install packages (Vercel) have it. Where it
  // is missing, point it at a stand-in so the app still builds and runs on file storage.
  ...(installed("pg") ? {} : { turbopack: { resolveAlias: { pg: "./src/server/storage/pg-missing.ts" } } }),
};

export default nextConfig;
