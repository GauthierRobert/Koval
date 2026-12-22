import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession, sessionMovingSeconds } from '../../../../services/history.service';
import { getMonday, toDateKey } from '../../../../utils/date.utils';

export type WeekItemKind = 'done' | 'planned' | 'missed' | 'skipped' | 'unplanned';

export interface WeekItem {
  id: string;
  kind: WeekItemKind;
  title: string;
  sport: string;
  seconds: number;
  /** Scheduled workout behind the item (opens its detail); absent for unplanned activities. */
  workout?: ScheduledWorkout;
  /** Recorded session (opens its analysis) when the item was done. */
  sessionId?: string;
}

export interface WeekDay {
  key: string;
  date: Date;
  isToday: boolean;
  items: WeekItem[];
}

export interface SportShare {
  sport: string;
  seconds: number;
  /** Share of the bar (0–100): done time over max(planned, done). */
  pct: number;
}

export interface WeekProgress {
  doneSeconds: number;
  plannedSeconds: number;
  bySport: SportShare[];
}

export interface WeekView {
  days: WeekDay[];
  progress: WeekProgress;
}

const SPORT_ORDER = ['SWIMMING', 'CYCLING', 'RUNNING', 'BRICK', 'GYM'];

/**
 * Monday–Sunday view of the week containing `today`: every scheduled workout with its status,
 * plus recorded activities that were not planned, and the done-vs-planned time.
 */
export function buildWeekView(
  schedule: ScheduledWorkout[],
  sessions: SavedSession[],
  today: Date,
): WeekView {
  const monday = getMonday(today);
  const todayKey = toDateKey(today);
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const key = toDateKey(date);
    return { key, date, isToday: key === todayKey, items: [] };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));

  const weekSessions = sessions.filter((s) => byKey.has(toDateKey(new Date(s.date))));
  const sessionByWorkout = new Map(
    weekSessions.filter((s) => s.scheduledWorkoutId).map((s) => [s.scheduledWorkoutId!, s]),
  );

  const doneBySport = new Map<string, number>();
  const addDone = (sport: string, seconds: number): void => {
    doneBySport.set(sport, (doneBySport.get(sport) ?? 0) + seconds);
  };

  let plannedSeconds = 0;
  for (const w of schedule) {
    const day = byKey.get(w.scheduledDate);
    if (!day) continue;
    const session = sessionByWorkout.get(w.id);
    const seconds = w.totalDurationSeconds ?? 0;
    if (w.status !== 'SKIPPED') plannedSeconds += seconds;
    // Marked as done without a recorded activity: its plan counts, as in the calendar.
    if (w.status === 'COMPLETED' && !session && !w.sessionId) addDone(w.sportType, seconds);
    day.items.push({
      id: w.id,
      kind: itemKind(w, !!session, todayKey),
      title: w.trainingTitle || w.title || '',
      sport: w.sportType,
      seconds: session ? sessionMovingSeconds(session) : seconds,
      workout: w,
      sessionId: session?.id,
    });
  }

  const linked = new Set(schedule.map((w) => w.id));
  for (const s of weekSessions) {
    if (s.scheduledWorkoutId && linked.has(s.scheduledWorkoutId)) continue;
    byKey.get(toDateKey(new Date(s.date)))!.items.push({
      id: s.id,
      kind: 'unplanned',
      title: s.title,
      sport: s.sportType,
      seconds: sessionMovingSeconds(s),
      sessionId: s.id,
    });
  }

  for (const s of weekSessions) addDone(s.sportType, sessionMovingSeconds(s));
  const doneSeconds = [...doneBySport.values()].reduce((a, b) => a + b, 0);
  const scale = Math.max(plannedSeconds, doneSeconds);
  const bySport = [...doneBySport.entries()]
    .sort(([a], [b]) => sportRank(a) - sportRank(b))
    .map(([sport, seconds]) => ({ sport, seconds, pct: scale > 0 ? (seconds / scale) * 100 : 0 }));

  return { days, progress: { doneSeconds, plannedSeconds, bySport } };
}

function itemKind(w: ScheduledWorkout, hasSession: boolean, todayKey: string): WeekItemKind {
  if (w.status === 'COMPLETED' || hasSession) return 'done';
  if (w.status === 'SKIPPED') return 'skipped';
  if (w.status === 'MISSED') return 'missed';
  return w.scheduledDate < todayKey ? 'missed' : 'planned';
}

function sportRank(sport: string): number {
  const i = SPORT_ORDER.indexOf(sport);
  return i < 0 ? SPORT_ORDER.length : i;
}

/** One day of the week profile: its summit, in the profile's own coordinates. */
export interface ProfilePeak {
  key: string;
  x: number;
  y: number;
  seconds: number;
}

export interface WeekProfile {
  width: number;
  height: number;
  /** Closed areas: everything the week holds, and the part already done. */
  planned: string;
  done: string;
  peaks: ProfilePeak[];
}

const COLUMN = 100;
const PROFILE_HEIGHT = 100;
/** Headroom above the hardest day, for its duration label. */
const SUMMIT = 8;
/** Valley between two days, as a share of the lower one. */
const VALLEY = 0.3;

/**
 * The week drawn like a stage profile: one climb per day, as high as the day is long. Rest days
 * are flat road. Skipped workouts do not count; a missed one does (it was on the route).
 */
export function buildWeekProfile(days: WeekDay[]): WeekProfile {
  const total = days.map((d) => sumSeconds(d.items.filter((i) => i.kind !== 'skipped')));
  const done = days.map((d) =>
    sumSeconds(d.items.filter((i) => i.kind === 'done' || i.kind === 'unplanned')),
  );
  const max = Math.max(...total, 1);
  const y = (seconds: number) => PROFILE_HEIGHT - (seconds / max) * (PROFILE_HEIGHT - SUMMIT);
  return {
    width: days.length * COLUMN,
    height: PROFILE_HEIGHT,
    planned: ridge(total.map(y)),
    done: ridge(done.map(y)),
    peaks: days.map((d, i) => ({
      key: d.key,
      x: i * COLUMN + COLUMN / 2,
      y: y(total[i]),
      seconds: total[i],
    })),
  };
}

function sumSeconds(items: WeekItem[]): number {
  return items.reduce((sum, i) => sum + i.seconds, 0);
}

/** Closed path through a summit at each column centre and a valley at each column edge. */
function ridge(summits: number[]): string {
  const base = PROFILE_HEIGHT;
  const valley = (a: number, b: number) => base - (base - Math.max(a, b)) * VALLEY;
  let path = `M0 ${base}`;
  let [px, py] = [0, base];
  const climb = (x: number, y: number) => {
    const mid = (px + x) / 2;
    path += ` C${mid} ${round(py)} ${mid} ${round(y)} ${x} ${round(y)}`;
    [px, py] = [x, y];
  };
  summits.forEach((summit, i) => {
    climb(i * COLUMN + COLUMN / 2, summit);
    const next = summits[i + 1];
    climb((i + 1) * COLUMN, next === undefined ? base : valley(summit, next));
  });
  return `${path} Z`;
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}
