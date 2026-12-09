/**
 * The storage contract. Everything above this layer (services, queue, API routes) talks to
 * a Store and never to files or SQL directly, so the backend is a configuration choice:
 *  - file-store: JSON files under PROMPT_RADAR_DATA_DIR (local development, no setup)
 *  - pg-store:   Postgres via DATABASE_URL (production, several servers)
 *
 * Operations are small and specific (save one answer, record one failure) rather than
 * "load the whole run, change it, write it back", so they map onto single SQL statements
 * and stay fast however many answers a run has.
 */
import type { Response, Run } from "@/domain/types";
import type { Project } from "@/domain/projects/types";
import type { Review } from "@/domain/review/types";

export interface Insights {
  findings: string[];
  source: "llm" | "rules";
  note?: string;
}

export class NotFound extends Error {
  constructor(what: string) {
    super(`${what} not found`);
  }
}

export interface Store {
  readonly kind: "file" | "postgres";

  listRuns(filter?: { projectId?: string; status?: Run["status"] }): Promise<Run[]>;
  getRun(id: string): Promise<Run | undefined>;
  insertRun(run: Run): Promise<Run>;
  /** Change a run's own fields. Calls for the same run are applied one at a time. */
  updateRun(id: string, change: (run: Run) => void): Promise<Run>;
  deleteRun(id: string): Promise<void>;

  /** Save answers (insert or replace). Clears the matching job failures and the cached findings. */
  putResponses(runId: string, responses: Response[]): Promise<void>;
  listResponses(runId: string): Promise<Response[]>;
  /** Ids of stored answers, cheaper than loading them (used by the queue). */
  responseIds(runId: string): Promise<Set<string>>;

  setFailure(runId: string, jobKey: string, error: string): Promise<void>;
  clearFailures(runId: string): Promise<void>;
  listFailures(runId: string): Promise<Record<string, string>>;

  getInsights(runId: string): Promise<Insights | undefined>;
  setInsights(runId: string, insights: Insights): Promise<void>;

  /** People's readings of answers, for measuring accuracy. One per answer and reviewer. */
  putReview(runId: string, review: Review): Promise<void>;
  listReviews(runId: string): Promise<Review[]>;

  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  saveProject(project: Project): Promise<Project>;
  deleteProject(id: string): Promise<void>;
  /**
   * Atomically move a project's nextCheckAt from `due` to `next`. Returns false if another
   * server already did, so a scheduled check is started exactly once.
   */
  claimCheck(projectId: string, due: string, next: string | undefined): Promise<boolean>;

  /**
   * Free-tier usage: add `n` requests to `key` for `period` (e.g. "gemini" / "2026-12-07")
   * only if the total stays within `limit`. Returns the new total, or null if refused.
   * Atomic, so servers sharing a database never overspend together.
   */
  useQuota(key: string, period: string, n: number, limit: number): Promise<number | null>;
  quotaUsed(key: string, period: string): Promise<number>;

  /**
   * Take or renew a named lease for `ttlMs`. True when `owner` holds it afterwards. Only one
   * owner at a time, so on serverless hosting a single instance works the queue.
   */
  claimLease(name: string, owner: string, ttlMs: number): Promise<boolean>;
  releaseLease(name: string, owner: string): Promise<void>;
}
