import { afterEach, describe, expect, it } from 'vitest';
import {
  buildWeekDays,
  formatDayTime,
  formatTimeOfDay,
  formatWeekRange,
  shiftWeek,
  toDateKey,
} from './date.utils';

/** ICU separates the time from AM/PM with a narrow no-break space. */
const plain = (text: string): string => text.replace(/[\u202f\u00a0]/g, ' ');

describe('date.utils', () => {
  const initialLang = document.documentElement.lang;
  afterEach(() => (document.documentElement.lang = initialLang));

  const inFrench = () => (document.documentElement.lang = 'fr');
  const inEnglish = () => (document.documentElement.lang = 'en');

  it('writes the time of day the way the UI language does', () => {
    inEnglish();
    expect(plain(formatTimeOfDay('2026-12-23T18:00:00'))).toBe('6:00 PM');
    inFrench();
    expect(formatTimeOfDay('2026-12-23T18:00:00')).toBe('18:00');
    expect(formatTimeOfDay(null)).toBe('');
    expect(formatTimeOfDay('not a date')).toBe('');
  });

  it('joins day and time', () => {
    inEnglish();
    expect(plain(formatDayTime('2026-12-23T18:00:00'))).toBe('Wed, Dec 23 · 6:00 PM');
    inFrench();
    expect(formatDayTime('2026-12-23T08:05:00')).toBe('mer. 23 déc. · 08:05');
    expect(formatDayTime(undefined)).toBe('');
  });

  it('writes a week in its shortest form', () => {
    inEnglish();
    expect(formatWeekRange('2026-12-21')).toBe('Dec 21 – 27');
    expect(formatWeekRange(new Date(2026, 11, 28))).toBe('Dec 28 – Jan 3');
    inFrench();
    expect(formatWeekRange('2026-12-21', '2026-12-27')).toBe('21 – 27 déc.');
    expect(formatWeekRange('2026-12-28')).toBe('28 déc. – 3 janv.');
  });

  it('steps by calendar days, whatever the clock changes', () => {
    // The week of 19 October 2026 plus one lands on Monday 26 October, after the change.
    expect(toDateKey(shiftWeek(new Date(2026, 9, 19), 1))).toBe('2026-10-26');
    expect(shiftWeek(new Date(2026, 9, 19), 1).getHours()).toBe(0);
    expect(
      buildWeekDays(new Date(2026, 9, 19))
        .map(toDateKey)
        .at(-1),
    ).toBe('2026-10-25');
  });
});
