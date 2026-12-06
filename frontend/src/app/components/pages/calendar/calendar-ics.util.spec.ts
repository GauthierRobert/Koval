import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../services/coach.service';
import {
  buildIcs,
  escapeIcsText,
  exportPeriodIcs,
  foldIcsLine,
  icsFileName,
} from './calendar-ics.util';

const LABELS = {
  calendarName: 'Koval workouts',
  fallbackTitle: 'Workout',
  duration: 'Time',
  distance: 'Distance',
};

const workout = (over: Partial<ScheduledWorkout> = {}): ScheduledWorkout => ({
  id: 'sw-1',
  trainingId: 't-1',
  athleteId: 'u-1',
  assignedBy: 'u-1',
  scheduledDate: '2026-12-31',
  status: 'PENDING',
  sportType: 'CYCLING',
  trainingTitle: 'Sweet spot, 2x20',
  totalDurationSeconds: 5400,
  tss: 85.4,
  estimatedDistance: 45000,
  ...over,
});

const NOW = new Date('2026-12-06T10:20:30.123Z');

describe('buildIcs', () => {
  it('writes one all-day event per planned workout with CRLF line endings', () => {
    const ics = buildIcs([workout()], LABELS, NOW);
    const lines = ics.split('\r\n');

    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(lines).toContain('UID:sw-1@koval-training');
    expect(lines).toContain('DTSTAMP:20261206T102030Z');
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231');
    // All-day DTEND is exclusive and rolls over the year.
    expect(lines).toContain('DTEND;VALUE=DATE:20270101');
    expect(lines).toContain('SUMMARY:Sweet spot\\, 2x20');
    expect(lines).toContain('DESCRIPTION:Time: 1h 30m\\nTSS: 85\\nDistance: 45.0 km');
    expect(lines).toContain('X-WR-CALNAME:Koval workouts');
  });

  it('leaves skipped workouts out, sorts by date and falls back to a default title', () => {
    const ics = buildIcs(
      [
        workout({ id: 'b', scheduledDate: '2026-12-10', trainingTitle: undefined }),
        workout({ id: 'skip', status: 'SKIPPED' }),
        workout({ id: 'a', scheduledDate: '2026-12-08' }),
      ],
      LABELS,
      NOW,
    );
    expect(ics).not.toContain('UID:skip@');
    expect(ics.indexOf('UID:a@')).toBeLessThan(ics.indexOf('UID:b@'));
    expect(ics).toContain('SUMMARY:Workout');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it('appends notes to the description', () => {
    const ics = buildIcs(
      [
        workout({
          notes: 'Easy; legs fresh',
          totalDurationSeconds: 0,
          tss: 0,
          estimatedDistance: 0,
        }),
      ],
      LABELS,
      NOW,
    );
    expect(ics).toContain('DESCRIPTION:\\nEasy\\; legs fresh');
  });
});

describe('ics helpers', () => {
  it('escapes RFC 5545 special characters', () => {
    expect(escapeIcsText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
  });

  it('folds lines longer than 75 octets', () => {
    const folded = foldIcsLine('SUMMARY:' + 'x'.repeat(100));
    const parts = folded.split('\r\n');
    expect(parts[0]).toHaveLength(75);
    expect(parts[1].startsWith(' ')).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe('SUMMARY:' + 'x'.repeat(100));
  });

  it('never splits a multi-byte character', () => {
    const line = 'SUMMARY:' + 'é'.repeat(60);
    const parts = foldIcsLine(line).split('\r\n');
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line);
  });

  it('downloads nothing when the period has no planned workout', () => {
    const range = { periodStart: new Date(), periodEnd: new Date() };
    expect(exportPeriodIcs([], range, (k) => k)).toBe(false);
    expect(exportPeriodIcs([workout({ status: 'SKIPPED' })], range, (k) => k)).toBe(false);
  });

  it('names the file after the period', () => {
    expect(icsFileName('2026-12-07', '2026-12-13')).toBe('koval-2026-12-07_2026-12-13.ics');
  });
});
