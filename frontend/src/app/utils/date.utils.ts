import { uiLocale } from './locale.util';
/**
 * Canonical date helpers for the calendar / scheduling feature surface.
 * Avoid re-implementing these in feature folders — extend this file instead.
 */

export const DAYS_IN_WEEK = 7;
export const MS_PER_DAY = 86_400_000;

/** Format a Date as the `yyyy-MM-dd` string used as a calendar grouping key. */
export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local `yyyy-MM-ddTHH:mm:ss` (no zone), the shape the backend's LocalDateTime fields expect. */
export function toLocalDateTimeString(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${toDateKey(d)}T${hh}:${mm}:${ss}`;
}

/** Date key for `today + daysOffset` (negative for past, positive for future). */
export function dateOffsetKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return toDateKey(d);
}

/** Returns the Monday (00:00:00 local) of the ISO week containing `d`. */
export function getMonday(d: Date): Date {
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  const m = new Date(d);
  m.setDate(d.getDate() + offset);
  m.setHours(0, 0, 0, 0);
  return m;
}

/** Returns the Sunday of the ISO week containing `d` (00:00:00 local). */
export function getSunday(d: Date): Date {
  const mon = getMonday(d);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return sun;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isToday(day: Date): boolean {
  return isSameDay(day, new Date());
}

type DateInput = Date | string | null | undefined;

/** A valid Date, or null. A bare `yyyy-MM-dd` is that local day, not midnight UTC. */
function toDate(value: DateInput): Date | null {
  if (!value) return null;
  const dayOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(dayOnly ? `${value}T00:00:00` : value);
  return isNaN(d.getTime()) ? null : d;
}

const DAY_STYLES = {
  short: { weekday: 'short', month: 'short', day: 'numeric' },
  year: { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' },
  long: { weekday: 'long', month: 'long', day: 'numeric' },
  full: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
  date: { month: 'short', day: 'numeric' },
  dateYear: { month: 'short', day: 'numeric', year: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DayStyle = keyof typeof DAY_STYLES;

/**
 * A day in the UI language. `short`: "Mon, Mar 5" / "lun. 5 mars"; `year`: "Mon, Mar 5, 2027" /
 * "lun. 5 mars 2027"; `long`: "Monday, March 5" / "lundi 5 mars"; `full` adds the year to it. Without weekday, `date`: "Mar 5" /
 * "5 mars"; `dateYear`: "Mar 5, 2027" / "5 mars 2027".
 */
export function formatDayHeader(value: DateInput, style: DayStyle = 'short'): string {
  return toDate(value)?.toLocaleDateString(uiLocale(), DAY_STYLES[style]) ?? '';
}

/** Clock time in the UI language: "6:00 PM" / "18:00" (same text as Angular's `shortTime`). */
export function formatTimeOfDay(value: DateInput): string {
  return toDate(value)?.toLocaleTimeString(uiLocale(), { timeStyle: 'short' }) ?? '';
}

/** "Mon, Mar 5 · 6:00 PM" / "lun. 5 mars · 18:00". */
export function formatDayTime(value: DateInput): string {
  const day = formatDayHeader(value);
  return day && `${day} · ${formatTimeOfDay(value)}`;
}

/**
 * Days of a week, shortest form in the UI language: "Dec 21 – 27", "Dec 28 – Jan 3" /
 * "21 – 27 déc.". `end` defaults to six days after `start`.
 */
export function formatWeekRange(start: DateInput, end?: DateInput): string {
  const from = toDate(start);
  if (!from) return '';
  const to = toDate(end) ?? addDays(from, DAYS_IN_WEEK - 1);
  const locale = uiLocale();
  const full = (d: Date): string =>
    d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  if (from.getMonth() !== to.getMonth()) return `${full(from)} – ${full(to)}`;
  return locale.startsWith('fr')
    ? `${from.getDate()} – ${full(to)}`
    : `${full(from)} – ${to.getDate()}`;
}

/** @deprecated Use {@link formatWeekRange}: same text everywhere. */
export const formatWeekRangeDash = formatWeekRange;

/** Same clock time `days` later (calendar days, so clock changes do not shift the date). */
function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(d.getDate() + days);
  return next;
}

/** Add `weeks` to a week-start Date and return a new Date. */
export function shiftWeek(weekStart: Date, weeks: number): Date {
  return addDays(weekStart, weeks * DAYS_IN_WEEK);
}

/** Build a 7-day array starting from `weekStart` (typically a Monday). */
export function buildWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: DAYS_IN_WEEK }, (_, i) => addDays(weekStart, i));
}

/** ISO-8601 week number (1–53) of `d`. */
export function isoWeekNumber(d: Date): number {
  return Number(isoWeekKey(d).slice(-2));
}

/** ISO-8601 week key of `d`, e.g. `2026-W09` (the period format of the analytics API). */
export function isoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
