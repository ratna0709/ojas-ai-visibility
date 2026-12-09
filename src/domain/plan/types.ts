/** The plan made from one run: tasks to do, and the projection the team committed to. */
import type { SourceType } from "@/domain/types";

export const TASK_STATUSES = ["To do", "In progress", "In review", "Done", "Dropped"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface PlanTask {
  id: string;
  title: string;
  owner: string;
  status: TaskStatus;
  /** How we will know it worked. */
  kpi: string;
  type: SourceType;
  /** The cited page this task is about, when it has one. */
  url?: string;
  createdAt: string;
}

export const SCENARIOS = ["Conservative", "Expected", "Optimistic", "Custom"] as const;
export type ScenarioName = (typeof SCENARIOS)[number];

/** A projection frozen at the moment it was saved, so later checks can be compared with it. */
export interface SavedProjection {
  scenario: ScenarioName;
  /** Website type -> number of target pages the team plans to get onto. */
  actions: Partial<Record<SourceType, number>>;
  /** Assumed share of reachable answers that start naming the client (0 to 1). */
  conversion: number;
  baseline: number;
  projected: number;
  savedAt: string;
}

export interface Plan {
  tasks: PlanTask[];
  projection?: SavedProjection;
}
