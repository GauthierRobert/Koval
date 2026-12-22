import { ScheduledWorkout } from '../../../services/coach.service';
import { formatDistance } from './calendar-totals.util';
import { formatDuration } from '../../shared/format/format.utils';
import { toDateKey } from './calendar.utils';

/** Labels the export needs; passed in so this file stays free of the translation service. */
export interface IcsLabels {
  calendarName: string;
  fallbackTitle: string;
  duration: string;
  distance: string;
}

/** RFC 5545 text escaping: backslash, semicolon, comma and newlines. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Folds a content line to 75 octets per RFC 5545 (continuation lines start with a space). */
export function foldIcsLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (size + len > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += len;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function dateValue(key: string): string {
  return key.replace(/-/g, '');
}

function nextDayKey(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function describe(sw: ScheduledWorkout, labels: IcsLabels): string {
  const lines: string[] = [];
  if (sw.totalDurationSeconds) {
    lines.push(`${labels.duration}: ${formatDuration(sw.totalDurationSeconds)}`);
  }
  if (sw.tss) lines.push(`TSS: ${Math.round(sw.tss)}`);
  const distance = formatDistance(sw.estimatedDistance, sw.sportType);
  if (distance) lines.push(`${labels.distance}: ${distance}`);
  if (sw.notes) lines.push('', sw.notes);
  return lines.join('\n');
}

/**
 * An iCalendar file with one all-day event per planned workout (skipped ones are left out).
 * The UID is stable per scheduled workout, so re-importing updates rather than duplicates.
 */
export function buildIcs(
  workouts: ScheduledWorkout[],
  labels: IcsLabels,
  now = new Date(),
): string {
  const stamp = utcStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Koval//Training Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(labels.calendarName)}`,
  ];
  const sorted = workouts
    .filter((sw) => sw.status !== 'SKIPPED' && !!sw.scheduledDate)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  for (const sw of sorted) {
    const title = sw.trainingTitle || sw.title || labels.fallbackTitle;
    const description = describe(sw, labels);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${sw.id}@koval-training`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateValue(sw.scheduledDate)}`,
      `DTEND;VALUE=DATE:${dateValue(nextDayKey(sw.scheduledDate))}`,
      `SUMMARY:${escapeIcsText(title)}`,
      ...(description ? [`DESCRIPTION:${escapeIcsText(description)}`] : []),
      `CATEGORIES:${escapeIcsText(sw.sportType)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/** `koval-2026-12-07_2026-12-13.ics` */
export function icsFileName(startKey: string, endKey: string): string {
  return `koval-${startKey}_${endKey}.ics`;
}

/**
 * Downloads `workouts` as `koval-<start>_<end>.ics` for the period of `range`, with labels read
 * through `t`. Returns false (and downloads nothing) when there is no workout to export.
 */
export function exportPeriodIcs(
  workouts: ScheduledWorkout[],
  range: { periodStart: Date; periodEnd: Date },
  t: (key: string) => string,
): boolean {
  if (!workouts.some((sw) => sw.status !== 'SKIPPED')) return false;
  const content = buildIcs(workouts, {
    calendarName: t('CALENDAR.EXPORT_CAL_NAME'),
    fallbackTitle: t('CALENDAR_WEEK.WORKOUT_FALLBACK_TITLE'),
    duration: t('CALENDAR.SUMMARY_TIME'),
    distance: t('CALENDAR.SUMMARY_DISTANCE'),
  });
  downloadIcs(content, icsFileName(toDateKey(range.periodStart), toDateKey(range.periodEnd)));
  return true;
}

/** Hands the file to the browser as a download. */
export function downloadIcs(content: string, fileName: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
