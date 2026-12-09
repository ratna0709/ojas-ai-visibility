/**
 * Runtime-only loading of the Anthropic SDK and zod. The bundler cannot see these requires,
 * so the app builds and runs (rule-based) even when the packages are not installed; they are
 * only needed once AI is switched on.
 */
import { createRequire } from "node:module";

export class LlmError extends Error {}

const req = createRequire(import.meta.url);
function load(id: string) {
  try {
    return req(id);
  } catch {
    throw new LlmError(`${id} is not installed (run npm install)`);
  }
}
const name = (...parts: string[]) => parts.join("/");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sdk = (): any => load(name("@anthropic-ai", "sdk"));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sdkZod = (): any => load(name("@anthropic-ai", "sdk", "helpers", "zod"));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const zod = (): any => load(["z", "od"].join(""));

/** Build a schema on first use, so zod is only loaded when Claude is actually called. */
export function lazySchema<T>(build: (z: typeof import("zod").z) => T): () => T {
  let s: T | undefined;
  return () => (s ??= build(zod().z));
}
