/**
 * Stand-in for the `pg` package, used only when it is not installed (see next.config.ts), so
 * the app still builds and runs on file storage. Setting DATABASE_URL without `pg` ends here.
 */
export class Pool {
  constructor() {
    throw new Error("DATABASE_URL is set but the `pg` package is not installed: run `npm install pg`");
  }
}
const pg = { Pool };
export default pg;
