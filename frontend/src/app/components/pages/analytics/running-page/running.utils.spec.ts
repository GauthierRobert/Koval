import { describe, expect, it } from 'vitest';
import {
  AerobicRun,
  AerobicTrend,
  PaceRecord,
} from '../../../../services/running-analytics.service';
import {
  aerobicHeadline,
  byWeek,
  decouplingLevel,
  exclusionCounts,
  formatPace,
  formatRaceTime,
  paceHeadline,
  paceRows,
} from './running.utils';

const rec = (durationSeconds: number, speedMps: number, sessionId = 'a'): PaceRecord => ({
  durationSeconds,
  speedMps,
  paceSecondsPerKm: Math.round(1000 / speedMps),
  distanceMeters: speedMps * durationSeconds,
  sessionId,
  date: '2026-11-02',
});

const run = (included: boolean, exclusion: AerobicRun['exclusion'] = null): AerobicRun => ({
  sessionId: Math.random().toString(36),
  title: 'Run',
  date: '2026-11-02',
  steadySeconds: 2400,
  distanceMeters: 8000,
  avgHeartRate: 140,
  speedMps: 3,
  efficiency: 1.28,
  decouplingPct: 3,
  included,
  exclusion,
});

const trendOf = (runs: AerobicRun[], fit: AerobicTrend['trend']): AerobicTrend => ({
  from: '2026-09-01',
  to: '2026-12-01',
  maxHeartRate: 185,
  heartRateCeiling: 157,
  runs,
  weeks: [],
  trend: fit,
  typicalDecouplingPct: 3,
});

describe('running utils', () => {
  it('formats paces and race times', () => {
    expect(formatPace(245)).toBe('4:05');
    expect(formatPace(299.6)).toBe('5:00');
    expect(formatPace(null)).toBe('—');
    expect(formatRaceTime(1185)).toBe('19:45');
    expect(formatRaceTime(5525)).toBe('1:32:05');
  });

  it('pairs period bests with all-time ones and flags new records', () => {
    const rows = paceRows(
      [rec(300, 4.5, 'old'), rec(1200, 4.2, 'new')],
      [rec(300, 4.3, 'p'), rec(1200, 4.2, 'new')],
    );

    expect(rows[0].isNew).toBe(false);
    expect(rows[0].ratio).toBeCloseTo(4.3 / 4.5);
    expect(rows[1].isNew).toBe(true);
    expect(paceHeadline(rows, 3)).toEqual({
      key: 'RUNNING.HEADLINE_NEW_ONE',
      params: { count: 1, list: '20 min' },
    });
  });

  it('points at the closest duration when there is no new record', () => {
    const rows = paceRows(
      [rec(300, 4.5), rec(1200, 4.2)],
      [rec(300, 4.05, 'x'), rec(1200, 4.0, 'x')],
    );

    expect(paceHeadline(rows, 2)).toEqual({
      key: 'RUNNING.HEADLINE_CLOSEST',
      params: { duration: '20 min', pct: 95 },
    });
    expect(paceHeadline(rows, 0).key).toBe('RUNNING.HEADLINE_NO_RUNS');
  });

  it('describes the aerobic trend or why there is none', () => {
    const fit = {
      startEfficiency: 1.2,
      endEfficiency: 1.26,
      changePct: 5.04,
      spanDays: 56,
      runs: 6,
    };

    expect(aerobicHeadline(trendOf([run(true)], fit))).toEqual({
      key: 'RUNNING.AEROBIC_HEADLINE_UP',
      params: { pct: '5.0', weeks: 8 },
    });
    expect(aerobicHeadline(trendOf([run(true)], { ...fit, changePct: -2.4 })).key).toBe(
      'RUNNING.AEROBIC_HEADLINE_DOWN',
    );
    expect(aerobicHeadline(trendOf([run(true)], { ...fit, changePct: 0.4 })).key).toBe(
      'RUNNING.AEROBIC_HEADLINE_FLAT',
    );
    expect(aerobicHeadline(trendOf([run(true), run(false, 'TOO_HARD')], null))).toEqual({
      key: 'RUNNING.AEROBIC_HEADLINE_TOO_FEW',
      params: { counted: 1, total: 2 },
    });
    expect(aerobicHeadline(trendOf([], null)).key).toBe('RUNNING.AEROBIC_HEADLINE_NO_RUNS');
  });

  it('groups excluded runs by reason, most frequent first', () => {
    const counts = exclusionCounts([
      run(true),
      run(false, 'HILLY'),
      run(false, 'TOO_HARD'),
      run(false, 'TOO_HARD'),
    ]);

    expect(counts).toEqual([
      { reason: 'TOO_HARD', count: 2 },
      { reason: 'HILLY', count: 1 },
    ]);
  });

  it('bands decoupling like the session analysis', () => {
    expect(decouplingLevel(3)).toBe('good');
    expect(decouplingLevel(7)).toBe('moderate');
    expect(decouplingLevel(12)).toBe('high');
  });
});

describe('byWeek', () => {
  it('sorts the weeks and keeps one point for each', () => {
    const week = (weekStart: string, efficiency: number) => ({ weekStart, efficiency });
    expect(
      byWeek([week('2026-03-09', 1.2), week('2026-03-02', 1.1), week('2026-03-09', 1.3)]),
    ).toEqual([week('2026-03-02', 1.1), week('2026-03-09', 1.3)]);
  });
});
