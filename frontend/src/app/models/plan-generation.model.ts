import { PlanPreviewResponse } from './notation.model';

export type PlanAiSport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'TRIATHLON';
export type PlanAiGoalType = 'RACE' | 'FITNESS' | 'BASE' | 'COMEBACK' | 'GENERAL';
export type PlanAiLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'ELITE';
export type DayCode = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

/** Answers of the "Generate a plan with AI" questionnaire, as `POST /api/plans/ai/generate` takes them. */
export interface PlanGenerationRequest {
  sport: PlanAiSport;
  goalType: PlanAiGoalType;
  /** One of the athlete's goals the plan prepares; the created plan is linked to it. */
  goalId?: string | null;
  goal?: string | null;
  raceName?: string | null;
  /** `YYYY-MM-DD`, inside the plan. */
  raceDate?: string | null;
  raceDistance?: string | null;
  targetTime?: string | null;
  /** `YYYY-MM-DD`, a Monday. */
  startDate: string;
  durationWeeks: number;
  level: PlanAiLevel;
  yearsTraining?: number | null;
  currentWeeklyHours?: number | null;
  availableWeeklyHours?: number | null;
  trainingDays: DayCode[];
  sessionsPerWeek: number;
  longSessionDay?: DayCode | null;
  maxWeekdayMinutes?: number | null;
  indoorTrainer?: boolean | null;
  focusAreas: string[];
  constraints?: string | null;
  preferences?: string | null;
  language: string;
}

/** A generated plan, not created yet: review it in the plan-from-text dialog. */
export interface PlanGenerationResponse {
  text: string;
  explanation: string;
  /** The goal to link the plan to when it is created. */
  goalId: string | null;
  preview: PlanPreviewResponse;
}
