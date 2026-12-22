import { ScheduledWorkout } from '../../../../services/coach.service';
import { SessionData } from '../../../../models/session-types.model';
import { toDateKey } from '../../../../utils/date.utils';
import { formatDuration } from '../../../shared/format/format.utils';

export interface BoardDay {
  /** YYYY-MM-DD. */
  key: string;
  date: Date;
  isToday: boolean;
  isPast: boolean;
  workouts: ScheduledWorkout[];
}

export interface WeekTotals {
  planned: number;
  completed: number;
  /** Those with an outcome, or whose day has passed: what `completed` is out of so far. */
  due: number;
  /** Seconds, all workouts of the week. */
  plannedSeconds: number;
  plannedTss: number;
}

/** The seven days from `weekStart` (a Monday), each with its workouts in schedule order. */
export function buildWeekBoard(
  weekStart: Date,
  workouts: readonly ScheduledWorkout[],
  today: Date = new Date(),
): BoardDay[] {
  const todayKey = toDateKey(today);
  const byDay = new Map<string, ScheduledWorkout[]>();
  for (const w of workouts) {
    const list = byDay.get(w.scheduledDate) ?? [];
    list.push(w);
    byDay.set(w.scheduledDate, list);
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
    const key = toDateKey(date);
    return {
      key,
      date,
      isToday: key === todayKey,
      isPast: key < todayKey,
      workouts: byDay.get(key) ?? [],
    };
  });
}

/** Coach-assigned workouts only: club sessions are not the athlete's plan. */
export function weekTotals(
  workouts: readonly ScheduledWorkout[],
  todayKey = toDateKey(new Date()),
): WeekTotals {
  const own = workouts.filter((w) => !w.isClubSession);
  return {
    planned: own.length,
    completed: own.filter((w) => w.status === 'COMPLETED').length,
    due: own.filter((w) => w.status !== 'PENDING' || w.scheduledDate < todayKey).length,
    plannedSeconds: own.reduce((sum, w) => sum + (w.totalDurationSeconds ?? 0), 0),
    plannedTss: Math.round(own.reduce((sum, w) => sum + (w.tss ?? 0), 0)),
  };
}

/** "1h 30m", "45 min"; empty for nothing. */
export function plannedDuration(seconds: number | null | undefined): string {
  return seconds && seconds > 0 ? formatDuration(seconds) : '';
}

export function workoutTitle(w: ScheduledWorkout): string {
  return w.trainingTitle || w.title || 'W-' + (w.trainingId ?? '').substring(0, 8);
}

export interface SportShare {
  sport: string;
  count: number;
  pct: number;
}

/** Share of sessions per sport, most frequent first. */
export function sportShares(sessions: readonly SessionData[]): SportShare[] {
  if (sessions.length === 0) return [];
  const counts = new Map<string, number>();
  for (const s of sessions) counts.set(s.sportType, (counts.get(s.sportType) ?? 0) + 1);
  return [...counts.entries()]
    .map(([sport, count]) => ({ sport, count, pct: Math.round((count * 100) / sessions.length) }))
    .sort((a, b) => b.count - a.count);
}
