/**
 * Store on local JSON files: one file per run and one per project. For development and
 * single-server use; production uses pg-store.
 *
 * Reads come from memory. Writes are serialised per run and written behind (at most one
 * file rewrite per FLUSH_MS per run), so a run with hundreds of answers does not rewrite
 * its file hundreds of times. If the server stops between flushes, the queue re-collects
 * the few answers that were not yet on disk.
 */
import { promises as fs } from "fs";
import path from "path";
import type { Project } from "@/domain/projects/types";
import type { Review } from "@/domain/review/types";
import type { Response, Run } from "@/domain/types";
import type { CrawlJob, CrawlUrlRecord, ExtractedPage, JobLog } from "@/domain/crawler/types";
import type { AnswerAnalysisRecord, CitationIntelligenceReport, CitationPageRecord } from "@/domain/citation-intelligence/types";
import type { PromptResearchItem, PromptResearchSession, PromptResearchSourceStatus } from "@/domain/prompt-research/types";
import { config } from "@/server/config";
import { NotFound, type Insights, type Store } from "./store";

interface RunRecord {
  run: Run;
  responses: Record<string, Response>;
  failures: Record<string, string>;
  insights?: Insights;
  /** `${responseId}|${reviewer}` -> review */
  reviews?: Record<string, Review>;
}

const RUNS = path.join(config.dataDir, "runs");
const PROJECTS = path.join(config.dataDir, "projects");
const CRAWLS = path.join(config.dataDir, "crawls");
const PAGES = path.join(config.dataDir, "pages");
const CITATION_INTEL = path.join(config.dataDir, "citation-intel");
const PROMPT_RESEARCH = path.join(config.dataDir, "prompt-research");
const LOGS = path.join(config.dataDir, "logs");
const USAGE = path.join(config.dataDir, "usage.json");
const FLUSH_MS = 400;

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

async function writeJson(dir: string, name: string, data: unknown) {
  await fs.mkdir(dir, { recursive: true });
  await writeAtomic(path.join(dir, name), data);
}

const safeKey = (s: string) => s.replace(/[^a-z0-9_-]/gi, "_");

// One shared load, so concurrent first calls cannot each read the file and lose a count.
let usageWrite: Promise<void> = Promise.resolve();
let usageLoad: Promise<Record<string, number>> | null = null;
function loadUsage() {
  return (usageLoad ??= (async () => {
    await fs.mkdir(config.dataDir, { recursive: true });
    try {
      return JSON.parse(await fs.readFile(USAGE, "utf8")) as Record<string, number>;
    } catch {
      return {};
    }
  })());
}

type State = {
  runs: Map<string, RunRecord>;
  projects: Map<string, Project>;
  locks: Map<string, Promise<unknown>>;
  flush: Map<string, { timer: ReturnType<typeof setTimeout> | null; writing: Promise<void> }>;
  loading?: Promise<void>;
};
const g = globalThis as { __prFileStore?: State };
const S: State = (g.__prFileStore ??= { runs: new Map(), projects: new Map(), locks: new Map(), flush: new Map() });

const safe = (id: string) => /^[a-z0-9-]+$/i.test(id);

async function readDir<T>(dir: string, each: (v: T) => void) {
  await fs.mkdir(dir, { recursive: true });
  for (const f of await fs.readdir(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      each(JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as T);
    } catch {
      /* skip unreadable or half-written file */
    }
  }
}

function load() {
  return (S.loading ??= (async () => {
    await readDir<RunRecord>(RUNS, (rec) => S.runs.set(rec.run.id, { ...rec, failures: rec.failures ?? {}, responses: rec.responses ?? {} }));
    await readDir<Project>(PROJECTS, (p) => S.projects.set(p.id, p));
  })());
}

async function writeAtomic(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

function scheduleWrite(id: string) {
  const f = S.flush.get(id) ?? { timer: null, writing: Promise.resolve() };
  S.flush.set(id, f);
  if (f.timer) return;
  f.timer = setTimeout(() => {
    f.timer = null;
    f.writing = f.writing
      .then(() => {
        const rec = S.runs.get(id);
        return rec ? writeAtomic(path.join(RUNS, `${id}.json`), rec) : undefined;
      })
      .catch(() => {});
  }, FLUSH_MS);
}

async function flushNow(id: string) {
  const f = S.flush.get(id);
  if (!f) return;
  if (f.timer) clearTimeout(f.timer);
  f.timer = null;
  await f.writing;
  S.flush.delete(id);
}

/** Serialise changes to one run; different runs never wait on each other. */
async function locked<T>(id: string, fn: (rec: RunRecord) => T): Promise<T> {
  await load();
  const prev = S.locks.get(id) ?? Promise.resolve();
  const next = prev.then(() => {
    const rec = S.runs.get(id);
    if (!rec) throw new NotFound(`Run ${id}`);
    const out = fn(rec);
    scheduleWrite(id);
    return out;
  });
  S.locks.set(id, next.catch(() => {}));
  return next;
}

const leases = new Map<string, { owner: string; until: number }>();

export const fileStore: Store = {
  kind: "file",

  async listRuns(filter) {
    await load();
    return [...S.runs.values()]
      .map((r) => r.run)
      .filter((r) => (!filter?.projectId || r.projectId === filter.projectId) && (!filter?.status || r.status === filter.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async getRun(id) {
    await load();
    return S.runs.get(id)?.run;
  },
  async insertRun(run) {
    await load();
    if (!safe(run.id)) throw new Error("bad id");
    S.runs.set(run.id, { run, responses: {}, failures: {} });
    await writeAtomic(path.join(RUNS, `${run.id}.json`), S.runs.get(run.id));
    return run;
  },
  updateRun: (id, change) =>
    locked(id, (rec) => {
      change(rec.run);
      return rec.run;
    }),
  async deleteRun(id) {
    await load();
    if (!safe(id)) return;
    S.runs.delete(id);
    await flushNow(id); // an in-flight write must not recreate the file
    await fs.rm(path.join(RUNS, `${id}.json`), { force: true });
  },

  putResponses: (runId, responses) =>
    locked(runId, (rec) => {
      for (const r of responses) {
        rec.responses[r.id] = r;
        delete rec.failures[r.id];
      }
      rec.insights = undefined;
    }),
  async listResponses(runId) {
    await load();
    return Object.values(S.runs.get(runId)?.responses ?? {});
  },
  async responseIds(runId) {
    await load();
    return new Set(Object.keys(S.runs.get(runId)?.responses ?? {}));
  },

  setFailure: (runId, key, error) =>
    locked(runId, (rec) => {
      rec.failures[key] = error.slice(0, 300);
    }),
  clearFailures: (runId) =>
    locked(runId, (rec) => {
      rec.failures = {};
    }),
  async listFailures(runId) {
    await load();
    return { ...(S.runs.get(runId)?.failures ?? {}) };
  },

  async getInsights(runId) {
    await load();
    return S.runs.get(runId)?.insights;
  },
  setInsights: (runId, insights) =>
    locked(runId, (rec) => {
      rec.insights = insights;
    }),

  putReview: (runId, review) =>
    locked(runId, (rec) => {
      (rec.reviews ??= {})[`${review.responseId}|${review.reviewer}`] = review;
    }),
  async listReviews(runId) {
    await load();
    return Object.values(S.runs.get(runId)?.reviews ?? {});
  },

  async listProjects() {
    await load();
    return [...S.projects.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async getProject(id) {
    await load();
    return S.projects.get(id);
  },
  async saveProject(p) {
    await load();
    if (!safe(p.id)) throw new Error("bad id");
    S.projects.set(p.id, p);
    await fs.mkdir(PROJECTS, { recursive: true });
    await writeAtomic(path.join(PROJECTS, `${p.id}.json`), p);
    return p;
  },
  async deleteProject(id) {
    await load();
    if (!safe(id)) return;
    S.projects.delete(id);
    await fs.rm(path.join(PROJECTS, `${id}.json`), { force: true });
  },
  async claimCheck(id, due, next) {
    await load();
    const p = S.projects.get(id);
    if (!p || p.nextCheckAt !== due) return false; // single process: this check-and-set cannot interleave
    const updated = { ...p, nextCheckAt: next };
    S.projects.set(id, updated);
    await writeAtomic(path.join(PROJECTS, `${id}.json`), updated);
    return true;
  },
  async useQuota(key, period, n, limit) {
    const usage = await loadUsage();
    const k = `${key}|${period}`;
    const used = (usage[k] ?? 0) + n;
    if (used > limit) return null; // check and add with no await in between: cannot interleave
    usage[k] = used;
    // Writes go one after another: two renames of the same temp file must not overlap.
    usageWrite = usageWrite.then(() => writeAtomic(USAGE, usage)).catch(() => {});
    await usageWrite;
    return used;
  },
  async quotaUsed(key, period) {
    return (await loadUsage())[`${key}|${period}`] ?? 0;
  },
  // One process owns the files, so leases only need to live in memory.
  async claimLease(name, owner, ttlMs) {
    const l = leases.get(name);
    if (l && l.owner !== owner && l.until > Date.now()) return false;
    leases.set(name, { owner, until: Date.now() + ttlMs });
    return true;
  },
  async releaseLease(name, owner) {
    if (leases.get(name)?.owner === owner) leases.delete(name);
  },

  async saveCrawlJob(job) {
    if (!safe(job.id)) throw new Error("bad id");
    await writeJson(CRAWLS, `${job.id}.job.json`, job);
    return job;
  },
  async getCrawlJob(id) {
    if (!safe(id)) return undefined;
    return readJson<CrawlJob>(path.join(CRAWLS, `${id}.job.json`));
  },
  async listCrawlJobs(filter) {
    const out: CrawlJob[] = [];
    await fs.mkdir(CRAWLS, { recursive: true });
    for (const f of await fs.readdir(CRAWLS)) {
      if (!f.endsWith(".job.json")) continue;
      const j = await readJson<CrawlJob>(path.join(CRAWLS, f));
      if (!j) continue;
      if (filter?.projectId && j.projectId !== filter.projectId) continue;
      if (filter?.runId && j.runId !== filter.runId) continue;
      if (filter?.status && j.status !== filter.status) continue;
      out.push(j);
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async putCrawlUrls(urls) {
    if (!urls.length) return;
    const byJob = new Map<string, CrawlUrlRecord[]>();
    for (const u of urls) {
      const list = byJob.get(u.jobId) ?? [];
      list.push(u);
      byJob.set(u.jobId, list);
    }
    for (const [jobId, list] of byJob) {
      if (!safe(jobId)) continue;
      const file = path.join(CRAWLS, `${jobId}.urls.json`);
      const map = (await readJson<Record<string, CrawlUrlRecord>>(file)) ?? {};
      for (const u of list) map[u.urlHash] = u;
      await writeJson(CRAWLS, `${jobId}.urls.json`, map);
    }
  },
  async listCrawlUrls(jobId, status) {
    if (!safe(jobId)) return [];
    const map = (await readJson<Record<string, CrawlUrlRecord>>(path.join(CRAWLS, `${jobId}.urls.json`))) ?? {};
    const all = Object.values(map);
    return status ? all.filter((u) => u.status === status) : all;
  },

  async putExtractedPage(page) {
    const dir = path.join(PAGES, safeKey(page.scopeKey));
    await writeJson(dir, `${safeKey(page.urlHash)}.json`, page);
  },
  async getExtractedPage(scopeKey, urlHash) {
    return readJson<ExtractedPage>(path.join(PAGES, safeKey(scopeKey), `${safeKey(urlHash)}.json`));
  },
  async listExtractedPages(scopeKey, domain) {
    const dir = path.join(PAGES, safeKey(scopeKey));
    const out: ExtractedPage[] = [];
    await readDir<ExtractedPage>(dir, (p) => {
      if (!domain || p.domain === domain) out.push(p);
    });
    return out;
  },

  async putCitationPages(runId, pages) {
    if (!safe(runId) || !pages.length) return;
    const file = path.join(CITATION_INTEL, `${runId}.pages.json`);
    const map = (await readJson<Record<string, CitationPageRecord>>(file)) ?? {};
    for (const p of pages) map[`${p.responseId}|${p.urlHash}`] = p;
    await writeJson(CITATION_INTEL, `${runId}.pages.json`, map);
  },
  async listCitationPages(runId) {
    if (!safe(runId)) return [];
    const map = (await readJson<Record<string, CitationPageRecord>>(path.join(CITATION_INTEL, `${runId}.pages.json`))) ?? {};
    return Object.values(map);
  },
  async putAnswerAnalyses(runId, analyses) {
    if (!safe(runId) || !analyses.length) return;
    const file = path.join(CITATION_INTEL, `${runId}.answers.json`);
    const map = (await readJson<Record<string, AnswerAnalysisRecord>>(file)) ?? {};
    for (const a of analyses) map[a.responseId] = a;
    await writeJson(CITATION_INTEL, `${runId}.answers.json`, map);
  },
  async listAnswerAnalyses(runId) {
    if (!safe(runId)) return [];
    const map = (await readJson<Record<string, AnswerAnalysisRecord>>(path.join(CITATION_INTEL, `${runId}.answers.json`))) ?? {};
    return Object.values(map);
  },
  async saveCitationIntelligence(report) {
    if (!safe(report.runId)) throw new Error("bad id");
    await writeJson(CITATION_INTEL, `${report.runId}.report.json`, report);
    return report;
  },
  async getCitationIntelligence(runId) {
    if (!safe(runId)) return undefined;
    return readJson<CitationIntelligenceReport>(path.join(CITATION_INTEL, `${runId}.report.json`));
  },
  async listActiveCitationIntelligence() {
    const out: CitationIntelligenceReport[] = [];
    await fs.mkdir(CITATION_INTEL, { recursive: true });
    for (const f of await fs.readdir(CITATION_INTEL)) {
      if (!f.endsWith(".report.json")) continue;
      const r = await readJson<CitationIntelligenceReport>(path.join(CITATION_INTEL, f));
      if (r && r.status !== "complete" && r.status !== "failed") out.push(r);
    }
    return out.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  },

  async savePromptResearchSession(session) {
    if (!safe(session.id)) throw new Error("bad id");
    await writeJson(PROMPT_RESEARCH, `${session.id}.session.json`, session);
    return session;
  },
  async getPromptResearchSession(id) {
    if (!safe(id)) return undefined;
    return readJson<PromptResearchSession>(path.join(PROMPT_RESEARCH, `${id}.session.json`));
  },
  async listPromptResearchSessions(projectId) {
    const out: PromptResearchSession[] = [];
    await fs.mkdir(PROMPT_RESEARCH, { recursive: true });
    for (const f of await fs.readdir(PROMPT_RESEARCH)) {
      if (!f.endsWith(".session.json")) continue;
      const s = await readJson<PromptResearchSession>(path.join(PROMPT_RESEARCH, f));
      if (s && (!projectId || s.projectId === projectId)) out.push(s);
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async putPromptResearchSource(source) {
    if (!safe(source.sessionId)) return;
    const file = path.join(PROMPT_RESEARCH, `${source.sessionId}.sources.json`);
    const map = (await readJson<Record<string, PromptResearchSourceStatus>>(file)) ?? {};
    map[source.sourceKey] = source;
    await writeJson(PROMPT_RESEARCH, `${source.sessionId}.sources.json`, map);
  },
  async listPromptResearchSources(sessionId) {
    if (!safe(sessionId)) return [];
    const map = (await readJson<Record<string, PromptResearchSourceStatus>>(path.join(PROMPT_RESEARCH, `${sessionId}.sources.json`))) ?? {};
    return Object.values(map);
  },
  async putPromptResearchItems(sessionId, items) {
    if (!safe(sessionId) || !items.length) return;
    const file = path.join(PROMPT_RESEARCH, `${sessionId}.items.json`);
    const map = (await readJson<Record<string, PromptResearchItem>>(file)) ?? {};
    for (const item of items) map[item.id] = item;
    await writeJson(PROMPT_RESEARCH, `${sessionId}.items.json`, map);
  },
  async replacePromptResearchItemsByKind(sessionId, kind, items) {
    if (!safe(sessionId)) return;
    const file = path.join(PROMPT_RESEARCH, `${sessionId}.items.json`);
    const map = (await readJson<Record<string, PromptResearchItem>>(file)) ?? {};
    for (const [id, item] of Object.entries(map)) {
      if (item.kind === kind) delete map[id];
    }
    for (const item of items) map[item.id] = item;
    await writeJson(PROMPT_RESEARCH, `${sessionId}.items.json`, map);
  },
  async listPromptResearchItems(sessionId, kind) {
    if (!safe(sessionId)) return [];
    const map = (await readJson<Record<string, PromptResearchItem>>(path.join(PROMPT_RESEARCH, `${sessionId}.items.json`))) ?? {};
    const all = Object.values(map);
    return kind ? all.filter((i) => i.kind === kind) : all;
  },

  async appendJobLog(log) {
    const file = path.join(LOGS, `${safeKey(log.jobType)}-${safeKey(log.refId)}.json`);
    const list = (await readJson<JobLog[]>(file)) ?? [];
    list.unshift(log);
    await writeJson(LOGS, `${safeKey(log.jobType)}-${safeKey(log.refId)}.json`, list.slice(0, 200));
  },
  async listJobLogs(jobType, refId) {
    return (await readJson<JobLog[]>(path.join(LOGS, `${safeKey(jobType)}-${safeKey(refId)}.json`))) ?? [];
  },
};
