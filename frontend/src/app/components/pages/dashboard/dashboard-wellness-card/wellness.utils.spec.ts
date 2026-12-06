import { describe, expect, it } from 'vitest';
import { WellnessTrend } from '../../../../services/wellness.service';
import {
  entryToInput,
  readinessNoteKey,
  sparklinePoints,
  wellnessReadiness,
} from './wellness.utils';

function trend(overrides: Partial<WellnessTrend>): WellnessTrend {
  const avg = {
    entries: 0,
    hrvRmssd: null,
    restingHr: null,
    sleepHours: null,
    sleepQuality: null,
    fatigue: null,
    soreness: null,
    stress: null,
    mood: null,
  };
  return {
    asOf: '2026-12-06',
    latest: { id: 'w', date: '2026-12-06', hrvRmssd: 50 },
    last7: avg,
    last28: avg,
    hrvBaseline: 60,
    hrvDeviationPct: -16.7,
    restingHrBaseline: 50,
    restingHrDeviation: 1,
    signal: 'LOW',
    entries: [],
    ...overrides,
  };
}

describe('wellnessReadiness', () => {
  it('is null without a trend, a signal or a recent reading', () => {
    expect(wellnessReadiness(null, 'fresh', '2026-12-06')).toBeNull();
    expect(wellnessReadiness(trend({ signal: null }), 'fresh', '2026-12-06')).toBeNull();
    const stale = trend({ latest: { id: 'w', date: '2026-12-01' } });
    expect(wellnessReadiness(stale, 'fresh', '2026-12-06')).toBeNull();
  });

  it('combines the wellness signal with the load-based form', () => {
    const r = wellnessReadiness(trend({}), 'fresh', '2026-12-07');
    expect(r).toEqual({
      signal: 'LOW',
      labelKey: 'WELLNESS.SIGNAL_LOW',
      noteKey: 'WELLNESS.NOTE_LOW_DESPITE_FORM',
      hrvDeviationPct: -16.7,
      restingHrDeviation: 1,
    });
  });
});

describe('readinessNoteKey', () => {
  it('picks advice from body and load', () => {
    expect(readinessNoteKey('LOW', 'stressed')).toBe('WELLNESS.NOTE_LOW');
    expect(readinessNoteKey('LOW', null)).toBe('WELLNESS.NOTE_LOW');
    expect(readinessNoteKey('CAUTION', 'fresh')).toBe('WELLNESS.NOTE_CAUTION');
    expect(readinessNoteKey('GOOD', 'stressed')).toBe('WELLNESS.NOTE_GOOD_UNDER_LOAD');
    expect(readinessNoteKey('GOOD', 'neutral')).toBe('WELLNESS.NOTE_GOOD');
  });
});

describe('sparklinePoints', () => {
  it('needs two values', () => {
    expect(
      sparklinePoints([{ id: 'a', date: '2026-12-01', hrvRmssd: 50 }], 'hrvRmssd', 100, 20),
    ).toBe('');
  });

  it('spaces points by date and scales values to the height', () => {
    const points = sparklinePoints(
      [
        { id: 'a', date: '2026-12-01', hrvRmssd: 50 },
        { id: 'b', date: '2026-12-02', restingHr: 48 },
        { id: 'c', date: '2026-12-03', hrvRmssd: 70 },
      ],
      'hrvRmssd',
      100,
      20,
    );
    expect(points).toBe('0.0,20.0 100.0,0.0');
  });
});

describe('entryToInput', () => {
  it('blanks every field without an entry and copies a saved one', () => {
    expect(entryToInput(null).hrvRmssd).toBeNull();
    expect(entryToInput({ id: 'a', date: '2026-12-01', mood: 4 }).mood).toBe(4);
  });
});
