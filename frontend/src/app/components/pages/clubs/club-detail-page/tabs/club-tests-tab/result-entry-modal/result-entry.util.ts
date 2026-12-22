import {
  ClubTestResult,
  RecordResultRequest,
  SegmentResultUnit,
  TestSegment,
} from '../../../../../../../services/club-test.service';

/** What is typed for one effort: minutes and seconds for a time or a pace, else a plain number. */
export interface ResultEntry {
  segment: TestSegment;
  minutes: number | null;
  seconds: number | null;
  numericValue: number | null;
}

export function isTimeUnit(unit: SegmentResultUnit): boolean {
  return unit === 'SECONDS' || unit === 'PACE_S_PER_KM' || unit === 'PACE_S_PER_100M';
}

export function toEntry(segment: TestSegment, result: ClubTestResult | null): ResultEntry {
  const value = result?.segmentResults?.[segment.id]?.value ?? null;
  const blank = { segment, minutes: null, seconds: null, numericValue: null };
  if (value === null) return blank;
  if (!isTimeUnit(segment.resultUnit)) return { ...blank, numericValue: value };
  const total = Math.round(value);
  return { ...blank, minutes: Math.floor(total / 60), seconds: total % 60 };
}

/** The value to save, or null when the effort is left empty. */
export function entryValue(entry: ResultEntry): number | null {
  const value = isTimeUnit(entry.segment.resultUnit)
    ? (entry.minutes ?? 0) * 60 + (entry.seconds ?? 0)
    : (entry.numericValue ?? 0);
  return value > 0 ? value : null;
}

/** What is wrong with one effort (a translation key), or null. An empty effort is allowed. */
export function entryProblem(entry: ResultEntry): string | null {
  const { minutes, seconds, numericValue } = entry;
  if ([minutes, seconds, numericValue].some((n) => n !== null && n < 0)) {
    return 'CLUB_TESTS.VALUE_NEGATIVE';
  }
  return seconds !== null && seconds > 59 ? 'CLUB_TESTS.SECONDS_TOO_HIGH' : null;
}

export function toSegmentResults(entries: ResultEntry[]): RecordResultRequest['segmentResults'] {
  const results: RecordResultRequest['segmentResults'] = {};
  for (const entry of entries) {
    const value = entryValue(entry);
    if (value !== null) results[entry.segment.id] = { value, unit: entry.segment.resultUnit };
  }
  return results;
}
