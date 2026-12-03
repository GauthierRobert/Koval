import { describe, expect, it } from 'vitest';
import { fitCompletedAt } from './workout-history-fit-parser';
import { toLocalDateTimeString } from '../../../utils/date.utils';

describe('fitCompletedAt', () => {
  it("uses the session's own end timestamp", () => {
    const end = new Date(2026, 4, 12, 8, 30, 0);
    expect(fitCompletedAt({ timestamp: end, start_time: new Date(2026, 4, 12, 7, 0, 0) })).toEqual(
      end,
    );
  });

  it('falls back to start + elapsed time', () => {
    const start = new Date(2026, 4, 12, 7, 0, 0);
    expect(fitCompletedAt({ start_time: start, total_elapsed_time: 3600 })).toEqual(
      new Date(2026, 4, 12, 8, 0, 0),
    );
  });

  it('returns undefined when the file has no usable time', () => {
    expect(fitCompletedAt({})).toBeUndefined();
    expect(fitCompletedAt({ timestamp: 'not a date' })).toBeUndefined();
  });
});

describe('toLocalDateTimeString', () => {
  it('formats local time without a zone', () => {
    expect(toLocalDateTimeString(new Date(2026, 0, 5, 7, 4, 9))).toBe('2026-01-05T07:04:09');
  });
});
