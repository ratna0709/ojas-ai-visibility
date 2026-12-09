/** Next.js calls this once when the server starts: start the check scheduler (Node runtime only). */
export async function register() {
  // On Vercel the process does not stay up: scheduled checks are started by the daily cron (api/cron).
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const { startScheduler } = await import("@/server/scheduler");
  startScheduler();
}
