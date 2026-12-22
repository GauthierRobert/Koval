import { PmcDataPoint, PmcSport } from '../../../services/metrics.service';
import { goalDate, RaceGoal } from '../../../services/race-goal.service';

/** Sport filter of the Form page, with its label key. */
export const PMC_SPORTS: readonly { sport: PmcSport; key: string }[] = [
  { sport: 'ALL', key: 'FORM.SPORT_ALL' },
  { sport: 'CYCLING', key: 'SPORT.CYCLING' },
  { sport: 'RUNNING', key: 'SPORT.RUNNING' },
  { sport: 'SWIMMING', key: 'SPORT.SWIMMING' },
];

/** Splits the backend PMC into actual points and its forecast (`predicted`) points. */
export function splitForecast(points: PmcDataPoint[]): {
  real: PmcDataPoint[];
  predicted: PmcDataPoint[];
} {
  return {
    real: points.filter((p) => !p.predicted),
    predicted: points.filter((p) => p.predicted),
  };
}

/** Weekly change in fitness above which injury risk climbs. */
export const RAMP_RATE_LIMIT = 8;

/** Change in fitness over each of the last `weeks` 7-day windows, oldest first. */
export function weeklyFitnessChange(real: PmcDataPoint[], weeks = 8): number[] {
  const out: number[] = [];
  const last = real.length - 1;
  for (let w = weeks - 1; w >= 0; w--) {
    const end = real[last - w * 7];
    const start = real[last - w * 7 - 7];
    out.push(end && start ? end.ctl - start.ctl : 0);
  }
  return out;
}

export interface WeekLoad {
  tss: number;
  planned: boolean;
}

/** TSS of the last `weeks` 7-day windows (oldest first), then the next 7 planned days. */
export function weeklyLoad(real: PmcDataPoint[], predicted: PmcDataPoint[], weeks = 8): WeekLoad[] {
  const sum = (pts: PmcDataPoint[]) => pts.reduce((s, p) => s + (p.dailyTss || 0), 0);
  const out: WeekLoad[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = real.length - w * 7;
    out.push({ tss: sum(real.slice(Math.max(0, end - 7), Math.max(0, end))), planned: false });
  }
  out.push({ tss: sum(predicted.slice(0, 7)), planned: true });
  return out;
}

/** How the last 7 days compare with the 4 weeks before them, in training load. */
export type WeekVerdict = 'LIGHT' | 'USUAL' | 'HARD' | 'VERY_HARD';

export interface WeekVsUsual {
  verdict: WeekVerdict;
  /** Average weekly load of the 4 weeks before. */
  usual: number;
  /** Difference with it, in percent, without sign. */
  pct: number;
}

/**
 * Was this week too hard? Load of the last 7 days against the average of the 4 weeks before:
 * within -20 % / +30 % is usual, above +50 % is a jump that calls for easy days. `null` without
 * earlier training to compare with.
 */
export function weekVsUsual(weeks: WeekLoad[]): WeekVsUsual | null {
  const done = weeks.filter((w) => !w.planned);
  const current = done.at(-1);
  const before = done.slice(-5, -1);
  const usual = before.reduce((s, w) => s + w.tss, 0) / Math.max(1, before.length);
  if (!current || usual < 1) return null;
  const ratio = current.tss / usual;
  return {
    verdict: ratio > 1.5 ? 'VERY_HARD' : ratio > 1.3 ? 'HARD' : ratio < 0.8 ? 'LIGHT' : 'USUAL',
    usual,
    pct: Math.round(Math.abs(ratio - 1) * 100),
  };
}

export interface GoalProjection {
  goal: RaceGoal;
  date: string;
  point: PmcDataPoint;
  /** Best form before or on race day, when it falls on another day. */
  peak: PmcDataPoint | null;
}

/** The nearest upcoming goal covered by the projection, with the projected values on race day. */
export function projectGoal(
  goals: RaceGoal[],
  predicted: PmcDataPoint[],
  today: string,
): GoalProjection | null {
  const byDate = new Map(predicted.map((p) => [p.date, p]));
  const upcoming = goals
    .map((goal) => ({ goal, date: goalDate(goal) }))
    .filter((g): g is { goal: RaceGoal; date: string } => !!g.date && g.date > today)
    .filter((g) => byDate.has(g.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.goal.priority.localeCompare(b.goal.priority));
  const next = upcoming[0];
  if (!next) return null;
  const point = byDate.get(next.date)!;
  const before = predicted.filter((p) => p.date <= next.date);
  const best = before.reduce((a, b) => (b.tsb > a.tsb ? b : a), point);
  return { goal: next.goal, date: next.date, point, peak: best.date !== point.date ? best : null };
}

/** What the fitness line did over the visible past, and where planned workouts take it. */
export interface FitnessStory {
  trend: 'UP' | 'DOWN' | 'FLAT';
  /** Fitness points gained or lost, without sign. */
  points: number;
  /** End of the projection, when workouts are planned in it. */
  planned: { ctl: number; date: string } | null;
}

export function fitnessStory(visible: PmcDataPoint[]): FitnessStory | null {
  const { real, predicted } = splitForecast(visible);
  if (real.length < 2) return null;
  const change = Math.round(real[real.length - 1].ctl) - Math.round(real[0].ctl);
  const last = predicted.at(-1);
  return {
    trend: change > 1 ? 'UP' : change < -1 ? 'DOWN' : 'FLAT',
    points: Math.abs(change),
    planned:
      last && predicted.some((p) => p.dailyTss > 0) ? { ctl: last.ctl, date: last.date } : null,
  };
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (new Date(to + 'T12:00:00').getTime() - new Date(from + 'T12:00:00').getTime()) / 86400000,
  );
}
