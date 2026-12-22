import { describe, expect, it } from 'vitest';
import { ClubTestResult, TestSegment } from '../../../../../../../services/club-test.service';
import { entryProblem, toEntry, toSegmentResults } from './result-entry.util';

const time = { id: 's1', label: '400 m', resultUnit: 'SECONDS' } as TestSegment;
const watts = { id: 's2', label: '20 min', resultUnit: 'WATTS' } as TestSegment;
const result = {
  segmentResults: { s1: { value: 95, unit: 'SECONDS' }, s2: { value: 280, unit: 'WATTS' } },
} as unknown as ClubTestResult;

describe('result entry', () => {
  it('shows a recorded result again, times split in minutes and seconds', () => {
    expect(toEntry(time, result)).toMatchObject({ minutes: 1, seconds: 35 });
    expect(toEntry(watts, result)).toMatchObject({ numericValue: 280 });
  });

  it('saves the efforts that have a value and leaves out the empty ones', () => {
    const entries = [{ ...toEntry(time, null), minutes: 6 }, toEntry(watts, null)];
    expect(toSegmentResults(entries)).toEqual({ s1: { value: 360, unit: 'SECONDS' } });
  });

  it('refuses 75 seconds and negative numbers, not an empty effort', () => {
    expect(entryProblem({ ...toEntry(time, null), seconds: 75 })).toBe(
      'CLUB_TESTS.SECONDS_TOO_HIGH',
    );
    expect(entryProblem({ ...toEntry(watts, null), numericValue: -5 })).toBe(
      'CLUB_TESTS.VALUE_NEGATIVE',
    );
    expect(entryProblem(toEntry(watts, null))).toBeNull();
  });
});
