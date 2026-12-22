import {
  DayCode,
  PlanAiGoalType,
  PlanAiLevel,
  PlanAiSport,
  PlanGenerationRequest,
} from '../../../../models/plan-generation.model';
import { goalDate, RaceGoal } from '../../../../services/race-goal.service';
import { toDateKey } from '../../../../utils/date.utils';

export type PlanAiStep = 'goal' | 'race' | 'schedule' | 'athlete' | 'review';

/** The questionnaire as it is being filled: choices the athlete must make start as `null`. */
export interface PlanAiAnswers {
  sport: PlanAiSport | null;
  goalType: PlanAiGoalType | null;
  goal: string;
  /** The athlete's goal picked in the race step: the created plan is linked to it. */
  goalId: string | null;
  raceName: string;
  raceDate: string;
  raceDistance: string;
  targetTime: string;
  startDate: string;
  durationWeeks: number | null;
  level: PlanAiLevel | null;
  yearsTraining: number | null;
  currentWeeklyHours: number | null;
  availableWeeklyHours: number | null;
  trainingDays: DayCode[];
  sessionsPerWeek: number | null;
  longSessionDay: DayCode | null;
  maxWeekdayMinutes: number | null;
  indoorTrainer: boolean | null;
  focusAreas: string[];
  constraints: string;
  preferences: string;
}

export const DAYS: readonly DayCode[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const SPORTS: readonly PlanAiSport[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'TRIATHLON'];
export const GOAL_TYPES: readonly PlanAiGoalType[] = [
  'RACE',
  'FITNESS',
  'BASE',
  'COMEBACK',
  'GENERAL',
];
export const LEVELS: readonly PlanAiLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE'];

/** What the athlete can ask the plan to work on, per sport (keys of `PLAN_AI.FOCUS`). */
export const FOCUS_AREAS: Record<PlanAiSport, readonly string[]> = {
  CYCLING: ['CLIMBING', 'SPRINT', 'THRESHOLD', 'VO2MAX', 'ENDURANCE', 'TIME_TRIAL', 'CADENCE'],
  RUNNING: ['SPEED', 'THRESHOLD', 'VO2MAX', 'ENDURANCE', 'HILLS', 'RUNNING_ECONOMY'],
  SWIMMING: ['TECHNIQUE', 'SPEED', 'THRESHOLD', 'ENDURANCE', 'OPEN_WATER'],
  TRIATHLON: ['SWIM', 'BIKE', 'RUN', 'BRICK', 'TRANSITIONS', 'OPEN_WATER'],
};

/** The Monday after `today` (today itself when it is a Monday). */
export function nextMonday(today: Date): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const offset = (8 - d.getDay()) % 7;
  d.setDate(d.getDate() + offset);
  return toDateKey(d);
}

export function defaultAnswers(today: Date): PlanAiAnswers {
  return {
    sport: null,
    goalType: null,
    goal: '',
    goalId: null,
    raceName: '',
    raceDate: '',
    raceDistance: '',
    targetTime: '',
    startDate: nextMonday(today),
    durationWeeks: 8,
    level: null,
    yearsTraining: null,
    currentWeeklyHours: null,
    availableWeeklyHours: 6,
    trainingDays: ['TUE', 'THU', 'SAT', 'SUN'],
    sessionsPerWeek: 4,
    longSessionDay: 'SAT',
    maxWeekdayMinutes: 75,
    indoorTrainer: null,
    focusAreas: [],
    constraints: '',
    preferences: '',
  };
}

/** What picking a goal fills in: the plan is linked to it. A date in the past is left to ask. */
export function goalAnswers(goal: RaceGoal, today: string): Partial<PlanAiAnswers> {
  const date = goalDate(goal) ?? '';
  return {
    goalId: goal.id,
    raceName: goal.title,
    raceDate: date >= today ? date : '',
    raceDistance: goal.distance ?? goal.race?.distance ?? '',
    targetTime: goal.targetTime ?? '',
  };
}

/** The race step is asked only when the goal is a race. */
export function stepsFor(a: PlanAiAnswers): PlanAiStep[] {
  return a.goalType === 'RACE'
    ? ['goal', 'race', 'schedule', 'athlete', 'review']
    : ['goal', 'schedule', 'athlete', 'review'];
}

function parseDay(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Weeks from the plan start so that the race falls in the last week (at least 1). */
export function weeksUntilRace(startDate: string, raceDate: string): number {
  const days = Math.floor((parseDay(raceDate) - parseDay(startDate)) / 86_400_000);
  return Math.max(1, Math.floor(days / 7) + 1);
}

/** What the backend accepts; an optional field may stay empty. */
export const LIMITS = {
  durationWeeks: [1, 52],
  sessionsPerWeek: [1, 14],
  availableWeeklyHours: [1, 40],
  maxWeekdayMinutes: [20, 600],
  yearsTraining: [0, 60],
  currentWeeklyHours: [0, 40],
} as const;

function outside(value: number | null, [min, max]: readonly [number, number]): boolean {
  return value !== null && !(value >= min && value <= max);
}

function wholeWithin(value: number | null, limits: readonly [number, number]): boolean {
  return Number.isInteger(value) && !outside(value, limits);
}

/** Translation keys of what blocks leaving `step` (empty when it is complete). */
export function stepErrors(step: PlanAiStep, a: PlanAiAnswers): string[] {
  const errors: string[] = [];
  switch (step) {
    case 'goal':
      if (!a.sport) errors.push('PLAN_AI.ERR_SPORT');
      if (!a.goalType) errors.push('PLAN_AI.ERR_GOAL');
      break;
    case 'race':
      if (!a.raceName.trim()) errors.push('PLAN_AI.ERR_RACE_NAME');
      if (!a.raceDate) errors.push('PLAN_AI.ERR_RACE_DATE');
      break;
    case 'schedule':
      if (!a.startDate) errors.push('PLAN_AI.ERR_START');
      if (!wholeWithin(a.durationWeeks, LIMITS.durationWeeks)) errors.push('PLAN_AI.ERR_WEEKS');
      if (a.trainingDays.length === 0) errors.push('PLAN_AI.ERR_DAYS');
      if (!wholeWithin(a.sessionsPerWeek, LIMITS.sessionsPerWeek)) {
        errors.push('PLAN_AI.ERR_SESSIONS');
      }
      if (outside(a.availableWeeklyHours, LIMITS.availableWeeklyHours)) {
        errors.push('PLAN_AI.ERR_HOURS');
      }
      if (
        a.maxWeekdayMinutes !== null &&
        !wholeWithin(a.maxWeekdayMinutes, LIMITS.maxWeekdayMinutes)
      ) {
        errors.push('PLAN_AI.ERR_WEEKDAY');
      }
      if (a.goalType === 'RACE' && a.raceDate && a.startDate && a.durationWeeks) {
        const weeks = Math.floor((parseDay(a.raceDate) - parseDay(a.startDate)) / 86_400_000 / 7);
        if (a.raceDate < a.startDate || weeks >= a.durationWeeks) {
          errors.push('PLAN_AI.ERR_RACE_OUTSIDE');
        }
      }
      break;
    case 'athlete':
      if (!a.level) errors.push('PLAN_AI.ERR_LEVEL');
      if (a.yearsTraining !== null && !wholeWithin(a.yearsTraining, LIMITS.yearsTraining)) {
        errors.push('PLAN_AI.ERR_YEARS');
      }
      if (outside(a.currentWeeklyHours, LIMITS.currentWeeklyHours)) {
        errors.push('PLAN_AI.ERR_CURRENT_HOURS');
      }
      break;
  }
  return errors;
}

function text(value: string): string | null {
  return value.trim() || null;
}

/** The request for the backend; race fields only for a race goal, focus keys as plain words. */
export function toRequest(a: PlanAiAnswers, language: string): PlanGenerationRequest {
  const race = a.goalType === 'RACE';
  return {
    sport: a.sport!,
    goalType: a.goalType!,
    goal: text(a.goal),
    goalId: race ? a.goalId : null,
    raceName: race ? text(a.raceName) : null,
    raceDate: race ? a.raceDate || null : null,
    raceDistance: race ? text(a.raceDistance) : null,
    targetTime: race ? text(a.targetTime) : null,
    startDate: a.startDate,
    durationWeeks: a.durationWeeks!,
    level: a.level!,
    yearsTraining: a.yearsTraining,
    currentWeeklyHours: a.currentWeeklyHours,
    availableWeeklyHours: a.availableWeeklyHours,
    trainingDays: DAYS.filter((d) => a.trainingDays.includes(d)),
    sessionsPerWeek: a.sessionsPerWeek!,
    longSessionDay:
      a.longSessionDay && a.trainingDays.includes(a.longSessionDay) ? a.longSessionDay : null,
    maxWeekdayMinutes: a.maxWeekdayMinutes,
    indoorTrainer: a.indoorTrainer,
    focusAreas: a.focusAreas.map((f) => f.toLowerCase().replace(/_/g, ' ')),
    constraints: text(a.constraints),
    preferences: text(a.preferences),
    language: (language || 'en').slice(0, 2),
  };
}
