import { describe, expect, it } from 'vitest';
import {
  ComparisonAlignedBlock,
  ComparisonSessionEntry,
} from '../../../services/session-comparison.service';
import {
  buildBarItems,
  buildMetricRows,
  efficiencyFactor,
  formatPaceSeconds,
} from './comparison.utils';
import { buildInsights } from './comparison-insights.utils';
import {
  averageIntervalDelta,
  buildBestEfforts,
  buildIntervalRows,
  hasPowerCurves,
} from './comparison-blocks.utils';

function session(over: Partial<ComparisonSessionEntry> = {}): ComparisonSessionEntry {
  return {
    id: 'a',
    title: 'Ride',
    completedAt: '2026-11-01T08:00:00Z',
    totalDurationSeconds: 3600,
    tss: 80,
    intensityFactor: 0.8,
    normalizedPower: 240,
    avgPower: 220,
    avgHR: 150,
    avgCadence: 90,
    avgSpeed: 9,
    totalDistance: 32000,
    rpe: null,
    blockSummaries: [],
    powerCurve: {},
    ...over,
  };
}

describe('buildBarItems', () => {
  it('scales bars to the row maximum and diffs against the reference', () => {
    const items = buildBarItems([200, 250, null], (v) => String(v), { unit: 'W' });
    expect(items.map((i) => i.letter)).toEqual(['A', 'B', 'C']);
    expect(items[0].pct).toBe(80);
    expect(items[1].pct).toBe(100);
    expect(items[0].delta).toBeNull();
    expect(items[1].delta).toEqual({ text: '+50 W', pct: 25, tone: 'neutral' });
    expect(items[2].display).toBeNull();
    expect(items[2].delta).toBeNull();
  });

  it('marks tiny differences as the same and colours metrics with a better direction', () => {
    const same = buildBarItems([100, 100.5], (v) => v.toFixed(1));
    expect(same[1].delta?.tone).toBe('same');
    const better = buildBarItems([1.5, 1.7], (v) => v.toFixed(2), { better: 'higher' });
    expect(better[1].delta?.tone).toBe('better');
    const worse = buildBarItems([1.5, 1.3], (v) => v.toFixed(2), { better: 'higher' });
    expect(worse[1].delta?.tone).toBe('worse');
    expect(worse[1].delta?.text).toBe('−0.20');
  });
});

describe('buildMetricRows', () => {
  it('keeps cycling metrics present on at least two sessions', () => {
    const rows = buildMetricRows([session(), session({ id: 'b', tss: 92 })], 'CYCLING');
    const keys = rows.map((r) => r.key);
    expect(keys).toContain('np');
    expect(keys).toContain('efficiency');
    expect(keys).not.toContain('pace');
    expect(keys).not.toContain('rpe');
    const tss = rows.find((r) => r.key === 'tss')!;
    expect(tss.items[1].delta?.text).toBe('+12 TSS');
  });

  it('shows pace for runs, with faster pace reading as better', () => {
    const rows = buildMetricRows(
      [
        session({ avgSpeed: 1000 / 300, normalizedPower: null, avgPower: null }),
        session({ id: 'b', avgSpeed: 1000 / 290, normalizedPower: null, avgPower: null }),
      ],
      'RUNNING',
    );
    const pace = rows.find((r) => r.key === 'pace')!;
    expect(pace.unit).toBe('/km');
    expect(pace.items[0].display).toBe('5:00');
    expect(pace.items[1].display).toBe('4:50');
    expect(pace.items[1].delta?.text).toBe('−0:10 /km');
    expect(pace.items[1].delta?.tone).toBe('better');
    expect(rows.some((r) => r.key === 'np')).toBe(false);
  });
});

describe('formatPaceSeconds', () => {
  it('never prints 60 seconds', () => {
    expect(formatPaceSeconds(299.7)).toBe('5:00');
  });
});

describe('efficiencyFactor', () => {
  it('uses NP over heart rate for rides and is null without heart rate', () => {
    expect(efficiencyFactor(session(), 'CYCLING')).toBeCloseTo(1.6);
    expect(efficiencyFactor(session({ avgHR: null }), 'CYCLING')).toBeNull();
    expect(efficiencyFactor(session(), 'SWIMMING')).toBeNull();
  });
});

describe('buildInsights', () => {
  it('describes load and aerobic efficiency against the reference', () => {
    const insights = buildInsights(
      [session(), session({ id: 'b', tss: 100, normalizedPower: 252, avgHR: 148 })],
      'CYCLING',
    );
    expect(insights[0]).toMatchObject({
      key: 'SESSION_COMPARE.INSIGHT_LOAD_HIGHER',
      params: { session: 'B', reference: 'A', pct: 25 },
    });
    expect(insights[1]).toMatchObject({
      key: 'SESSION_COMPARE.INSIGHT_EFFICIENCY_BETTER_POWER',
      tone: 'better',
    });
  });

  it('falls back to duration when load is similar and names the best efforts', () => {
    const insights = buildInsights(
      [
        session({ powerCurve: { '300': 300 } }),
        session({ id: 'b', totalDurationSeconds: 4800, powerCurve: { '300': 320 } }),
      ],
      'CYCLING',
    );
    expect(insights.map((i) => i.key)).toEqual([
      'SESSION_COMPARE.INSIGHT_DURATION_LONGER',
      'SESSION_COMPARE.INSIGHT_EFFICIENCY_SAME',
      'SESSION_COMPARE.INSIGHT_BEST_EFFORTS',
    ]);
    expect(insights[2].params).toEqual({ session: 'B', efforts: '5 min (320 W)' });
  });
});

describe('best efforts', () => {
  it('lists durations two sessions share', () => {
    const rows = buildBestEfforts([
      session({ powerCurve: { '5': 900, '60': 450 } }),
      session({ id: 'b', powerCurve: { '60': 470 } }),
    ]);
    expect(rows.map((r) => r.label)).toEqual(['1 min']);
    expect(rows[0].items[1].delta?.text).toBe('+20 W');
    expect(hasPowerCurves([session({ powerCurve: { '5': 1 } }), session()])).toBe(false);
  });
});

describe('buildIntervalRows', () => {
  const cell = (sessionId: string, actualPower: number, present = true) => ({
    sessionId,
    present,
    durationSeconds: 300,
    targetPower: 250,
    actualPower,
    actualHR: 160,
    actualCadence: 90,
  });

  it('matches cells by session id and averages the deltas', () => {
    const blocks: ComparisonAlignedBlock[] = [
      { label: 'Int 1', type: 'INTERVAL', perSession: [cell('b', 275), cell('a', 250)] },
      { label: 'Cool', type: 'COOLDOWN', perSession: [cell('a', 150), cell('b', 0, false)] },
    ];
    const rows = buildIntervalRows(blocks, [session(), session({ id: 'b' })]);
    expect(rows[0].isWork).toBe(true);
    expect(rows[0].items[0].display).toBe('250');
    expect(rows[0].items[1].delta?.pct).toBe(10);
    expect(rows[0].items[0].meta).toBe('5 min · 160 bpm');
    expect(rows[1].items[1].display).toBeNull();
    expect(averageIntervalDelta(rows, 1)).toBe(10);
  });

  it('falls back to heart rate when no session has power', () => {
    const rows = buildIntervalRows(
      [{ label: 'Rep', type: 'INTERVAL', perSession: [cell('a', 0), cell('b', 0)] }],
      [session(), session({ id: 'b' })],
    );
    expect(rows[0].metric).toBe('hr');
    expect(rows[0].items[0].display).toBe('160');
  });
});
