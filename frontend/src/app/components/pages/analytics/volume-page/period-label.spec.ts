import { describe, expect, it } from 'vitest';
import { formatPeriodLabel, isoWeekMonday } from './period-label';

describe('formatPeriodLabel', () => {
  it('resolves the Monday of an ISO week', () => {
    expect(isoWeekMonday(2026, 1).toISOString().slice(0, 10)).toBe('2025-12-29');
    expect(isoWeekMonday(2026, 41).toISOString().slice(0, 10)).toBe('2026-10-05');
  });

  it('formats ISO weeks as a date range', () => {
    expect(formatPeriodLabel('2026-W41', 'en-US')).toBe('Oct 5 – Oct 11');
  });

  it('formats months with the month name', () => {
    expect(formatPeriodLabel('2026-03', 'en-US')).toBe('March 2026');
  });

  it('returns unknown formats unchanged', () => {
    expect(formatPeriodLabel('whatever')).toBe('whatever');
  });
});
