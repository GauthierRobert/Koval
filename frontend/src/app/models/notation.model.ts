import { WorkoutBlock } from './training.model';

/** A problem on one line of a batch or plan text. `line` is 1-based; 0 means the whole text. */
export interface NotationLineError {
  line: number;
  message: string;
}

/** One workout's notation read by the backend; `error` is set (and blocks empty) when invalid. */
export interface NotationParseResponse {
  blocks: WorkoutBlock[];
  estimatedDurationSeconds?: number;
  estimatedDistance?: number;
  estimatedTss?: number;
  estimatedIf?: number;
  error?: { message: string; position: number } | null;
}

/** One workout of a batch or plan as it will be created. `existing` = already in the library. */
export interface WorkoutPreview {
  line: number;
  key?: string | null;
  title: string;
  sport: string;
  trainingType?: string | null;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  estimatedTss?: number | null;
  existing: boolean;
}

export interface BatchPreviewResponse {
  workouts: WorkoutPreview[];
  errors: NotationLineError[];
  valid: boolean;
}

export interface ImportedTraining {
  id: string;
  title: string;
  sport: string;
  durationSeconds?: number | null;
  estimatedTss?: number | null;
}

export interface BatchImportResponse {
  trainings: ImportedTraining[];
}

export interface PlanDayPreview {
  dayOfWeek: string;
  workouts: string[];
  notes?: string | null;
}

export interface PlanWeekPreview {
  weekNumber: number;
  label?: string | null;
  targetTss?: number | null;
  estimatedTss: number;
  days: PlanDayPreview[];
}

export interface PlanPreviewResponse {
  title?: string | null;
  sport: string;
  startDate?: string | null;
  durationWeeks: number;
  workouts: WorkoutPreview[];
  weeks: PlanWeekPreview[];
  errors: NotationLineError[];
  valid: boolean;
}

export interface PlanImportResponse {
  planId: string;
  title: string;
  sport: string;
  durationWeeks: number;
  plannedWorkouts: number;
  trainings: ImportedTraining[];
}

/** What the import dialog works on: a list of workouts, or a whole plan. */
export type NotationImportMode = 'batch' | 'plan';
