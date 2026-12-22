import { TrainingPlan } from '../../../models/plan.model';
import { goalDate, RaceGoal, RaceGoalSport } from '../../../services/race-goal.service';

export type GoalPriority = RaceGoal['priority'];
export type GoalSportIcon = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM';

export const GOAL_SPORTS: RaceGoalSport[] = [
  'CYCLING',
  'RUNNING',
  'SWIMMING',
  'TRIATHLON',
  'OTHER',
];
export const GOAL_PRIORITIES: GoalPriority[] = ['A', 'B', 'C'];

const DAY_MS = 86_400_000;
const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 };

/** A goal decorated with everything the page needs to render it, computed once. */
export interface GoalView {
  goal: RaceGoal;
  date: Date | null;
  /** Whole days from today to the race; null when the race has no date yet. */
  days: number | null;
  upcoming: boolean;
  isPrimary: boolean;
}

export interface GoalMonthGroup {
  /** `YYYY-MM`, or `tbd` for goals whose race has no date. */
  key: string;
  date: Date | null;
  goals: GoalView[];
}

/** Sport icon for a goal sport (triathlon shows the multisport icon). */
export function sportIcon(sport: string | undefined | null): GoalSportIcon {
  switch (sport) {
    case 'CYCLING':
    case 'RUNNING':
    case 'SWIMMING':
      return sport;
    case 'TRIATHLON':
    case 'BRICK':
      return 'BRICK';
    default:
      return 'GYM';
  }
}

export function parseGoalDate(value: string | undefined | null): Date | null {
  if (!value) return null;
  // Date-only strings are parsed as local midnight so the day never shifts across time zones.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + 'T00:00:00') : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

export function daysBetween(from: Date, to: Date): number {
  const a = new Date(from);
  const b = new Date(to);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

/**
 * Decorates goals and sorts them: upcoming first (soonest first, undated last, priority as
 * tie-break), then past ones (most recent first). The primary goal is the next A race, or
 * the next race of any priority when no A race is planned.
 */
export function buildGoalViews(goals: RaceGoal[], today = new Date()): GoalView[] {
  const views: GoalView[] = goals.map((goal) => {
    const date = parseGoalDate(goalDate(goal));
    const days = date ? daysBetween(today, date) : null;
    return { goal, date, days, upcoming: days === null || days >= 0, isPrimary: false };
  });

  const time = (v: GoalView) => v.date?.getTime() ?? Number.POSITIVE_INFINITY;
  const prio = (v: GoalView) => PRIORITY_ORDER[v.goal.priority] ?? 3;
  const upcoming = views
    .filter((v) => v.upcoming)
    .sort((a, b) => time(a) - time(b) || prio(a) - prio(b));
  const past = views.filter((v) => !v.upcoming).sort((a, b) => time(b) - time(a));

  const primary = upcoming.find((v) => v.goal.priority === 'A') ?? upcoming[0];
  if (primary) primary.isPrimary = true;
  return [...upcoming, ...past];
}

/** The plan that prepares a goal: a running one first, never a cancelled or finished one. */
export function planForGoal(
  goal: RaceGoal,
  plans: Pick<TrainingPlan, 'id' | 'status' | 'goalRaceId'>[],
): string | null {
  const linked = plans.filter(
    (p) => p.goalRaceId === goal.id && p.status !== 'CANCELLED' && p.status !== 'COMPLETED',
  );
  return (linked.find((p) => p.status === 'ACTIVE') ?? linked[0])?.id ?? null;
}

/** Groups upcoming goals by calendar month; undated goals go to a trailing `tbd` group. */
export function groupByMonth(views: GoalView[]): GoalMonthGroup[] {
  const groups: GoalMonthGroup[] = [];
  const byKey = new Map<string, GoalMonthGroup>();
  for (const v of views) {
    const key = v.date
      ? `${v.date.getFullYear()}-${String(v.date.getMonth() + 1).padStart(2, '0')}`
      : 'tbd';
    let group = byKey.get(key);
    if (!group) {
      const monthStart = v.date ? new Date(v.date.getFullYear(), v.date.getMonth(), 1) : null;
      group = { key, date: monthStart, goals: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.goals.push(v);
  }
  // Views arrive date-sorted with undated last, so only `tbd` may need moving.
  return [...groups.filter((g) => g.key !== 'tbd'), ...groups.filter((g) => g.key === 'tbd')];
}

/**
 * Share of the preparation already behind the athlete, from the day the goal was set to race
 * day (0–100). Null when either date is unknown or the window is empty.
 */
export function preparationProgress(view: GoalView, today = new Date()): number | null {
  const created = parseGoalDate(view.goal.createdAt);
  if (!created || !view.date) return null;
  const total = daysBetween(created, view.date);
  if (total <= 0) return null;
  const elapsed = daysBetween(created, today);
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
}

export interface SeasonMonth {
  key: string;
  date: Date;
  isCurrent: boolean;
  goals: GoalView[];
}

export interface SeasonMarker {
  view: GoalView;
  /** Position on the season strip, 0–100. */
  x: number;
}

export interface Season {
  months: SeasonMonth[];
  markers: SeasonMarker[];
  /** Position of today on the strip, 0–100. */
  todayX: number;
  /** Dated goals after the 12-month window. */
  later: number;
}

/** The next 12 months starting with the current one, with each dated goal placed in its month. */
export function buildSeason(views: GoalView[], today = new Date()): Season {
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 12, 1);
  const span = end.getTime() - start.getTime();
  const months: SeasonMonth[] = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth() + i, 1);
    return { key: `${date.getFullYear()}-${date.getMonth()}`, date, isCurrent: i === 0, goals: [] };
  });

  const markers: SeasonMarker[] = [];
  let later = 0;
  const dated = views
    .filter((v): v is GoalView & { date: Date } => !!v.date)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  for (const v of dated) {
    if (v.date >= end) {
      later++;
      continue;
    }
    if (v.date < start) continue;
    const index =
      (v.date.getFullYear() - start.getFullYear()) * 12 + v.date.getMonth() - start.getMonth();
    months[index].goals.push(v);
    markers.push({ view: v, x: ((v.date.getTime() - start.getTime()) / span) * 100 });
  }
  // A races last so they paint above smaller dots on the same day.
  markers.sort(
    (a, b) =>
      (PRIORITY_ORDER[b.view.goal.priority] ?? 3) - (PRIORITY_ORDER[a.view.goal.priority] ?? 3),
  );

  return {
    months,
    markers,
    todayX: ((today.getTime() - start.getTime()) / span) * 100,
    later,
  };
}
