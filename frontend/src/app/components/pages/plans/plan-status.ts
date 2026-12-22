import { PlanWeek, TrainingPlan } from '../../../models/plan.model';

/** Where today falls in a plan that has a start date. */
export interface PlanTiming {
  state: 'upcoming' | 'running' | 'over';
  /** Current week (1-based): the first one before the start, the last one after the end. */
  week: number;
}

const MS_PER_DAY = 86_400_000;

function utcDay(key: string): number {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Null when the plan has no start date. Dates are `yyyy-MM-dd` keys, so no time zone shifts. */
export function planTiming(
  plan: Pick<TrainingPlan, 'startDate' | 'durationWeeks' | 'weeks'>,
  today: string,
): PlanTiming | null {
  if (!plan.startDate) return null;
  const total = plan.weeks?.length || plan.durationWeeks;
  const days = Math.round((utcDay(today) - utcDay(plan.startDate)) / MS_PER_DAY);
  if (days < 0) return { state: 'upcoming', week: 1 };
  const week = Math.floor(days / 7) + 1;
  return week > total ? { state: 'over', week: total } : { state: 'running', week };
}

/** A `yyyy-MM-dd` key as a local date, for formatting. */
export function dateOfKey(key: string): Date {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function weekWorkouts(week: PlanWeek): number {
  return (week.days ?? []).reduce((n, d) => n + (d.trainingIds?.length ?? 0), 0);
}

export function planWorkouts(plan: Pick<TrainingPlan, 'weeks'>): number {
  return (plan.weeks ?? []).reduce((n, w) => n + weekWorkouts(w), 0);
}

const STATUS_ORDER = ['ACTIVE', 'PAUSED', 'DRAFT', 'COMPLETED', 'CANCELLED'];

/** What the athlete is following first, then what they are preparing, then what is behind them. */
export function sortPlans(plans: TrainingPlan[]): TrainingPlan[] {
  return [...plans].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
}
