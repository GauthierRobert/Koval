import { PlanAnalytics, PlanProgress, PlanWeek, TrainingPlan } from '../../../models/plan.model';
import { ScheduledWorkout, ScheduleStatus } from '../../../services/coach.service';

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

/** `key` moved by a number of days (calendar days, so clock changes never shift it). */
export function shiftKey(key: string, days: number): string {
  return new Date(utcDay(key) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Monday of the week `key` falls in: plan weeks always run Monday to Sunday. */
export function mondayOf(key: string): string {
  return shiftKey(key, -((new Date(utcDay(key)).getUTCDay() + 6) % 7));
}

/** Null when the plan has no start date. Dates are `yyyy-MM-dd` keys, so no time zone shifts. */
export function planTiming(
  plan: Pick<TrainingPlan, 'startDate' | 'durationWeeks' | 'weeks'>,
  today: string,
): PlanTiming | null {
  if (!plan.startDate) return null;
  const total = plan.weeks?.length || plan.durationWeeks;
  const days = Math.round((utcDay(today) - utcDay(mondayOf(plan.startDate))) / MS_PER_DAY);
  if (utcDay(today) < utcDay(plan.startDate)) return { state: 'upcoming', week: 1 };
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

/**
 * Week a paused plan stopped in, where it should be picked up. Pausing takes the workouts after
 * that day off the calendar, so the last week still holding calendar entries is where it stopped
 * (or the one after when nothing was taken off it). Older plans have no entries left: fall back to
 * the last week with a workout done.
 */
export function pausedWeek(
  plan: Pick<TrainingPlan, 'weeks'>,
  analytics: PlanAnalytics | null,
): number {
  const total = plan.weeks.length;
  const onCalendar = plan.weeks.filter((w) => w.days.some((d) => d.scheduledWorkoutIds?.length));
  const last = onCalendar.at(-1);
  if (last) {
    const unfinished = last.days.some((d) => d.trainingIds.length && !d.scheduledWorkoutIds.length);
    return Math.min(total, unfinished ? last.weekNumber : last.weekNumber + 1);
  }
  const done = (analytics?.weeklyBreakdown ?? []).filter((w) => w.workoutsCompleted > 0).at(-1);
  if (!done) return 1;
  const unfinished = done.workoutsCompleted < done.workoutsTotal;
  return Math.min(total, unfinished ? done.weekNumber : done.weekNumber + 1);
}

/** Start date to activate a plan with so that its week `week` begins on the Monday of `date`. */
export function startDateFor(date: string, week: number): string {
  return shiftKey(mondayOf(date), -(week - 1) * 7);
}

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/**
 * Workouts dated from `from` up to, not including, `until` in a plan started on `startDate`.
 * Activating schedules every one from today on, those of the weeks before the resumed one included.
 */
export function workoutsBetween(
  plan: Pick<TrainingPlan, 'weeks'>,
  startDate: string,
  from: string,
  until: string,
): number {
  const monday = mondayOf(startDate);
  return plan.weeks
    .flatMap((w) =>
      w.days.map((d) => ({
        date: shiftKey(monday, (w.weekNumber - 1) * 7 + DAYS.indexOf(d.dayOfWeek)),
        count: d.trainingIds.length,
      })),
    )
    .filter((d) => d.date >= from && d.date < until)
    .reduce((n, d) => n + d.count, 0);
}

/** Last day (Sunday) of a plan of `weeks` weeks started on `startDate`. */
export function planEnd(startDate: string, weeks: number): string {
  return shiftKey(mondayOf(startDate), weeks * 7 - 1);
}

/** What became of a planned workout; one left behind counts as missed before the nightly job says so. */
export function workoutStatus(w: ScheduledWorkout, today: string): ScheduleStatus {
  return w.status === 'PENDING' && w.scheduledDate < today ? 'MISSED' : w.status;
}

/** The athlete's next workout of the plan: today's or a later one, not done yet. */
export function nextWorkout(schedule: ScheduledWorkout[], today: string): ScheduledWorkout | null {
  return schedule.find((w) => w.status === 'PENDING' && w.scheduledDate >= today) ?? null;
}

/**
 * Pausing removes the workouts ahead from the calendar, so the backend's total only counts what is
 * behind: a paused plan is measured against everything it plans.
 */
export function shownProgress(
  plan: TrainingPlan,
  progress: PlanProgress | null,
): PlanProgress | null {
  if (!progress || plan.status === 'DRAFT') return null;
  if (plan.status !== 'PAUSED') return progress;
  const perAthlete = planWorkouts(plan) * Math.max(1, plan.athleteIds.length);
  const total = Math.max(progress.totalWorkouts, perAthlete);
  return {
    ...progress,
    totalWorkouts: total,
    completionPercent: total ? Math.round((progress.completedWorkouts / total) * 100) : 0,
  };
}
