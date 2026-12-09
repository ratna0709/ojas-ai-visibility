/**
 * Packages the app loads only when a feature is switched on, and that may not be installed:
 * the Anthropic SDK and zod (AI features, paid, off by default) and `pg` (only with
 * DATABASE_URL). Declared loosely so the app type-checks and builds without them.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare module "@anthropic-ai/sdk" {
  export default class Anthropic {
    constructor(opts?: any);
    [key: string]: any;
  }
}

declare module "zod" {
  export namespace z {
    type ZodTypeAny = any;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type infer<T> = any;
  }
  export const z: any;
}

declare module "pg";
