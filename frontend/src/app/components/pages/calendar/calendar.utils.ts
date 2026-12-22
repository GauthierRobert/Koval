import { CalendarClubSession } from '../../../services/calendar.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { RaceGoal } from '../../../services/race-goal.service';
import { TrainingPlan } from '../../../models/plan.model';
import { DAYS_IN_WEEK, getMonday, MS_PER_DAY, toDateKey } from '../../../utils/date.utils';

export { toDateKey } from '../../../utils/date.utils';

export type CalendarMode = 'week' | 'month';

export interface CalendarDay {
  date: Date;
  key: string;
  isToday: boolean;
  isPast: boolean;
}

export interface ScheduledEntry {
  kind: 'scheduled';
  scheduled: ScheduledWorkout;
}
export interface FusedEntry {
  kind: 'fused';
  scheduled: ScheduledWorkout;
  session: SavedSession;
}
export interface StandaloneEntry {
  kind: 'standalone';
  session: SavedSession;
}
export interface ClubSessionEntry {
  kind: 'club-session';
  clubSession: CalendarClubSession;
  linkedSession?: SavedSession;
}
export type CalendarEntry = ScheduledEntry | FusedEntry | StandaloneEntry | ClubSessionEntry;
export type EntriesByDay = Map<string, CalendarEntry[]>;

export interface ClubCalendarPreferences {
  hiddenClubIds: string[];
  hiddenGroupIds: string[];
  hiddenRecurringTemplateIds: string[];
  hideSingleSessions: boolean;
}

export const EMPTY_PREFS: ClubCalendarPreferences = {
  hiddenClubIds: [],
  hiddenGroupIds: [],
  hiddenRecurringTemplateIds: [],
  hideSingleSessions: false,
};

/** A distinct recurring session series surfaced in the calendar, used to drive per-series filtering. */
export interface RecurringSeries {
  templateId: string;
  clubId: string;
  title: string;
}

/** The date window the calendar shows: one week, or the whole weeks covering one month. */
export interface CalendarRange {
  mode: CalendarMode;
  anchor: Date;
  days: CalendarDay[];
  /** First and last day of the period itself (the month, not the padded grid). */
  periodStart: Date;
  periodEnd: Date;
  startKey: string;
  endKey: string;
}

/** Planned versus done load over a set of entries. */
export interface LoadSummary {
  plannedSec: number;
  plannedTss: number;
  doneSec: number;
  doneTss: number;
  plannedCount: number;
  doneCount: number;
}

export interface PlanWeekLabel {
  id: string;
  title: string;
  week: number;
  totalWeeks: number;
  label: string | null;
}

export interface DayVm {
  day: CalendarDay;
  entries: CalendarEntry[];
  goals: RaceGoal[];
  summary: LoadSummary;
  /** TSS shown in the day header: what was done, or what is planned for days still ahead. */
  loadTss: number;
  inPeriod: boolean;
}

export interface WeekRowVm {
  key: string;
  isoWeek: number;
  days: DayVm[];
  summary: LoadSummary;
  plan: PlanWeekLabel | null;
}

function startOfToday(): Date {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
}

function makeDays(first: Date, count: number): CalendarDay[] {
  const today = startOfToday();
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(first);
    date.setDate(first.getDate() + i);
    return {
      date,
      key: toDateKey(date),
      isToday: date.getTime() === today.getTime(),
      isPast: date.getTime() < today.getTime(),
    };
  });
}

/** The Monday-first week containing `anchor`, or the whole weeks covering its month. */
export function buildRange(mode: CalendarMode, anchor: Date): CalendarRange {
  if (mode === 'week') {
    const days = makeDays(getMonday(anchor), DAYS_IN_WEEK);
    return {
      mode,
      anchor,
      days,
      periodStart: days[0].date,
      periodEnd: days[6].date,
      startKey: days[0].key,
      endKey: days[6].key,
    };
  }
  const periodStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const periodEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const gridStart = getMonday(periodStart);
  const span = Math.round((periodEnd.getTime() - gridStart.getTime()) / MS_PER_DAY) + 1;
  const days = makeDays(gridStart, Math.ceil(span / DAYS_IN_WEEK) * DAYS_IN_WEEK);
  return {
    mode,
    anchor,
    days,
    periodStart,
    periodEnd,
    startKey: days[0].key,
    endKey: days[days.length - 1].key,
  };
}

/** Moves the anchor by one period (week or month) in `direction`. */
export function shiftAnchor(mode: CalendarMode, anchor: Date, direction: -1 | 1): Date {
  const next = new Date(anchor);
  if (mode === 'week') {
    next.setDate(next.getDate() + direction * DAYS_IN_WEEK);
  } else {
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
  }
  return next;
}

/** ISO-8601 week number. */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
}

/** Club sessions keep their start time; everything else keeps the order it was planned in. */
function entryTime(e: CalendarEntry): string {
  return e.kind === 'club-session' ? (e.clubSession.scheduledAt?.slice(11, 16) ?? '') : '';
}

function push(byDay: EntriesByDay, key: string, entry: CalendarEntry): void {
  const list = byDay.get(key);
  if (list) list.push(entry);
  else byDay.set(key, [entry]);
}

/**
 * Groups planned workouts, recorded sessions and club sessions per day. A completed workout and the
 * session that fulfilled it become one `fused` entry; a session linked to a club session is shown
 * on that club session rather than on its own.
 */
export function buildEntriesByDay(
  scheduled: ScheduledWorkout[],
  sessions: SavedSession[],
  clubSessions: CalendarClubSession[] = [],
): EntriesByDay {
  const byDay: EntriesByDay = new Map();
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const consumed = new Set<string>();

  for (const sw of scheduled) {
    const session = sw.sessionId ? sessionById.get(sw.sessionId) : undefined;
    if (sw.status === 'COMPLETED' && session) {
      consumed.add(session.id);
      push(byDay, sw.scheduledDate, { kind: 'fused', scheduled: sw, session });
    } else {
      push(byDay, sw.scheduledDate, { kind: 'scheduled', scheduled: sw });
    }
  }

  const sessionByClubSessionId = new Map<string, SavedSession>();
  for (const sess of sessions) {
    if (sess.clubSessionId) {
      sessionByClubSessionId.set(sess.clubSessionId, sess);
      consumed.add(sess.id);
    }
  }

  for (const sess of sessions) {
    if (consumed.has(sess.id)) continue;
    push(byDay, toDateKey(new Date(sess.date)), { kind: 'standalone', session: sess });
  }

  for (const cs of clubSessions) {
    if (!cs.scheduledAt) continue;
    const linkedSession = sessionByClubSessionId.get(cs.id);
    push(byDay, cs.scheduledAt.split('T')[0], {
      kind: 'club-session',
      clubSession: cs,
      linkedSession,
    });
  }

  for (const list of byDay.values()) {
    list.sort((a, b) => entryTime(a).localeCompare(entryTime(b)));
  }
  return byDay;
}

export function filterClubSessions(
  sessions: CalendarClubSession[],
  prefs: ClubCalendarPreferences,
): CalendarClubSession[] {
  return sessions.filter((s) => {
    if (prefs.hiddenClubIds.includes(s.clubId)) return false;
    if (s.clubGroupId && prefs.hiddenGroupIds.includes(s.clubGroupId)) return false;
    if (s.recurringTemplateId)
      return !prefs.hiddenRecurringTemplateIds.includes(s.recurringTemplateId);
    return !prefs.hideSingleSessions;
  });
}

export function hiddenFilterCount(prefs: ClubCalendarPreferences): number {
  return (
    prefs.hiddenClubIds.length +
    prefs.hiddenGroupIds.length +
    prefs.hiddenRecurringTemplateIds.length +
    (prefs.hideSingleSessions ? 1 : 0)
  );
}

/** Distinct recurring series per club, and whether any one-off session is in range. */
export function indexFilterOptions(sessions: CalendarClubSession[]): {
  seriesByClub: Map<string, RecurringSeries[]>;
  hasSingleSessions: boolean;
} {
  const seriesByClub = new Map<string, RecurringSeries[]>();
  const seen = new Set<string>();
  let hasSingleSessions = false;
  for (const s of sessions) {
    if (!s.recurringTemplateId) {
      hasSingleSessions = true;
      continue;
    }
    if (seen.has(s.recurringTemplateId)) continue;
    seen.add(s.recurringTemplateId);
    const list = seriesByClub.get(s.clubId) ?? [];
    list.push({ templateId: s.recurringTemplateId, clubId: s.clubId, title: s.title });
    seriesByClub.set(s.clubId, list);
  }
  return { seriesByClub, hasSingleSessions };
}

export function emptySummary(): LoadSummary {
  return { plannedSec: 0, plannedTss: 0, doneSec: 0, doneTss: 0, plannedCount: 0, doneCount: 0 };
}

/** Adds one entry's planned and done load to `acc`. Skipped workouts count as neither. */
function addEntry(acc: LoadSummary, e: CalendarEntry): void {
  if (e.kind === 'scheduled' || e.kind === 'fused') {
    const sw = e.scheduled;
    if (sw.status === 'SKIPPED') return;
    acc.plannedCount++;
    acc.plannedSec += sw.totalDurationSeconds ?? 0;
    acc.plannedTss += sw.tss ?? 0;
    if (e.kind === 'fused') {
      acc.doneCount++;
      acc.doneSec += e.session.totalDuration ?? 0;
      acc.doneTss += e.session.tss ?? 0;
    } else if (sw.status === 'COMPLETED') {
      acc.doneCount++;
      acc.doneSec += sw.totalDurationSeconds ?? 0;
      acc.doneTss += sw.tss ?? 0;
    }
    return;
  }
  const session = e.kind === 'standalone' ? e.session : e.linkedSession;
  if (session) {
    acc.doneCount++;
    acc.doneSec += session.totalDuration ?? 0;
    acc.doneTss += session.tss ?? 0;
  }
}

export function summarize(entries: Iterable<CalendarEntry>): LoadSummary {
  const acc = emptySummary();
  for (const e of entries) addEntry(acc, e);
  return acc;
}

export function mergeSummaries(list: LoadSummary[]): LoadSummary {
  return list.reduce(
    (acc, s) => ({
      plannedSec: acc.plannedSec + s.plannedSec,
      plannedTss: acc.plannedTss + s.plannedTss,
      doneSec: acc.doneSec + s.doneSec,
      doneTss: acc.doneTss + s.doneTss,
      plannedCount: acc.plannedCount + s.plannedCount,
      doneCount: acc.doneCount + s.doneCount,
    }),
    emptySummary(),
  );
}

export function groupGoalsByDay(goals: RaceGoal[]): Map<string, RaceGoal[]> {
  const byDay = new Map<string, RaceGoal[]>();
  for (const g of goals) {
    const date = g.race?.scheduledDate;
    if (!date) continue;
    byDay.set(date, [...(byDay.get(date) ?? []), g]);
  }
  return byDay;
}

const PLAN_STATUSES = new Set(['ACTIVE', 'PAUSED', 'COMPLETED']);

/** The plan week that `weekStart` (a Monday) falls in, for the first plan running then. */
export function planWeekAt(plans: TrainingPlan[], weekStart: Date): PlanWeekLabel | null {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  for (const p of plans) {
    if (!PLAN_STATUSES.has(p.status) || !p.startDate) continue;
    const start = new Date(p.startDate + (p.startDate.length === 10 ? 'T00:00:00' : ''));
    const end = new Date(start);
    end.setDate(end.getDate() + p.durationWeeks * DAYS_IN_WEEK - 1);
    if (start > weekEnd || end < weekStart) continue;
    const elapsed = Math.floor((weekStart.getTime() - start.getTime()) / MS_PER_DAY);
    const week = Math.max(1, Math.min(p.durationWeeks, Math.floor(elapsed / DAYS_IN_WEEK) + 1));
    const label = p.weeks?.find((w) => w.weekNumber === week)?.label ?? null;
    return { id: p.id, title: p.title, week, totalWeeks: p.durationWeeks, label };
  }
  return null;
}

export function buildDayVms(
  range: CalendarRange,
  entriesByDay: EntriesByDay,
  goalsByDay: Map<string, RaceGoal[]>,
): DayVm[] {
  const start = range.periodStart.getTime();
  const end = range.periodEnd.getTime();
  return range.days.map((day) => {
    const entries = entriesByDay.get(day.key) ?? [];
    const time = day.date.getTime();
    const summary = summarize(entries);
    const showDone = day.isPast || summary.doneTss > 0;
    return {
      day,
      entries,
      goals: goalsByDay.get(day.key) ?? [],
      summary,
      loadTss: Math.round(showDone ? summary.doneTss : summary.plannedTss),
      inPeriod: time >= start && time <= end,
    };
  });
}

export function buildWeekRows(days: DayVm[], plans: TrainingPlan[]): WeekRowVm[] {
  const rows: WeekRowVm[] = [];
  for (let i = 0; i < days.length; i += DAYS_IN_WEEK) {
    const week = days.slice(i, i + DAYS_IN_WEEK);
    rows.push({
      key: week[0].day.key,
      isoWeek: isoWeek(week[0].day.date),
      days: week,
      summary: mergeSummaries(week.map((d) => d.summary)),
      plan: planWeekAt(plans, week[0].day.date),
    });
  }
  return rows;
}

export function entryTrackKey(e: CalendarEntry): string {
  switch (e.kind) {
    case 'fused':
      return 'fused-' + e.scheduled.id;
    case 'scheduled':
      return 'sw-' + e.scheduled.id;
    case 'club-session':
      return 'club-' + e.clubSession.id;
    default:
      return 'sess-' + e.session.id;
  }
}

/** "1h 05m", "45m", or "" for nothing. */
export function formatDurationShort(seconds: number | undefined | null): string {
  if (!seconds || seconds <= 0) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function entrySport(e: CalendarEntry): string {
  switch (e.kind) {
    case 'scheduled':
    case 'fused':
      return e.scheduled.sportType;
    case 'standalone':
      return e.session.sportType;
    default:
      return e.clubSession.sport ?? 'CYCLING';
  }
}

/** Something was actually done: a completed workout, a recorded activity, a ridden club session. */
export function entryDone(e: CalendarEntry): boolean {
  if (e.kind === 'scheduled') return e.scheduled.status === 'COMPLETED';
  if (e.kind === 'club-session') return !!e.linkedSession;
  return true;
}

/** "Dec 21 – 27" / "21 – 27 déc." for a week, "December" / "Décembre" for a month (no year). */
export function periodTitle(
  range: Pick<CalendarRange, 'mode' | 'periodStart' | 'periodEnd'>,
  format: (date: Date, pattern: string) => string,
  locale: string,
): string {
  const { mode, periodStart: start, periodEnd: end } = range;
  if (mode !== 'week') {
    const month = format(start, 'MMMM');
    return month.charAt(0).toUpperCase() + month.slice(1);
  }
  const sameMonth = start.getMonth() === end.getMonth();
  if (locale.startsWith('fr')) {
    return `${format(start, sameMonth ? 'd' : 'd MMM')} – ${format(end, 'd MMM')}`;
  }
  return `${format(start, 'MMM d')} – ${format(end, sameMonth ? 'd' : 'MMM d')}`;
}
