import { describe, expect, it } from 'vitest';
import { ExplorerSession } from '../../../../services/performance-analytics.service';
import {
  correlationStrength,
  filterSessions,
  histogram,
  linearFit,
  rollingAverage,
  scatterPoints,
  summarize,
  trendChangePct,
  trendPoints,
} from './explorer-stats';

const DAY = 86_400_000;
const session = (
  id: string,
  day: number,
  metrics: ExplorerSession['metrics'],
  extra: Partial<ExplorerSession> = {},
): ExplorerSession => ({
  sessionId: id,
  completedAt: new Date(Date.UTC(2026, 0, 1) + day * DAY).toISOString(),
  sport: 'CYCLING',
  title: id,
  race: false,
  metrics,
  ...extra,
});

describe('filterSessions', () => {
  const sessions = [
    session('a', 0, {}),
    session('b', 1, {}, { sport: 'RUNNING', race: true }),
    session('c', 2, {}, { race: true }),
  ];

  it('keeps every sport when none is picked', () => {
    expect(filterSessions(sessions, { sports: [], raceFilter: 'ALL' })).toHaveLength(3);
  });

  it('filters by sport and races', () => {
    expect(
      filterSessions(sessions, { sports: ['CYCLING'], raceFilter: 'ALL' }).map((s) => s.sessionId),
    ).toEqual(['a', 'c']);
    expect(
      filterSessions(sessions, { sports: [], raceFilter: 'RACES_ONLY' }).map((s) => s.sessionId),
    ).toEqual(['b', 'c']);
    expect(
      filterSessions(sessions, { sports: [], raceFilter: 'WITHOUT_RACES' }).map((s) => s.sessionId),
    ).toEqual(['a']);
  });
});

describe('points', () => {
  it('converts to display units, skips missing values and sorts by time', () => {
    const pts = trendPoints(
      [
        session('b', 2, { duration: 7200 }),
        session('a', 1, { duration: 3600 }),
        session('c', 3, {}),
      ],
      'duration',
    );
    expect(pts.map((p) => [p.sessionId, p.y])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('needs both metrics for a scatter point', () => {
    const pts = scatterPoints(
      [session('a', 0, { tss: 50, duration: 3600 }), session('b', 0, { tss: 70 })],
      'duration',
      'tss',
    );
    expect(pts).toEqual([expect.objectContaining({ sessionId: 'a', x: 1, y: 50 })]);
  });
});

describe('rollingAverage', () => {
  it('averages the trailing window only', () => {
    const pts = [0, 10, 40].map((d, i) => ({
      sessionId: `${i}`,
      title: '',
      time: d * DAY,
      x: d * DAY,
      y: (i + 1) * 10,
    }));
    expect(rollingAverage(pts, 28).map((p) => p.y)).toEqual([10, 15, 30]);
  });
});

describe('linearFit', () => {
  it('finds a perfect line', () => {
    const fit = linearFit([1, 2, 3, 4].map((x) => ({ x, y: 2 * x + 1 })))!;
    expect(fit.slope).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(1);
    expect(fit.r).toBeCloseTo(1);
  });

  it('is null with too few points or no spread', () => {
    expect(
      linearFit([
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ]),
    ).toBeNull();
    expect(linearFit([1, 2, 3].map((y) => ({ x: 5, y })))).toBeNull();
  });
});

describe('summaries', () => {
  it('summarizes values', () => {
    expect(summarize([3, 1, 4, 2])).toEqual({ count: 4, mean: 2.5, median: 2.5, min: 1, max: 4 });
    expect(summarize([])).toBeNull();
  });

  it('bins every value', () => {
    const values = Array.from({ length: 100 }, (_, i) => i);
    const bins = histogram(values);
    expect(bins).toHaveLength(10);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(100);
    expect(histogram([5, 5])).toEqual([{ from: 5, to: 5, count: 2 }]);
  });

  it('measures the change of a trend', () => {
    const pts = [100, 105, 110].map((y, i) => ({ sessionId: `${i}`, title: '', time: i, x: i, y }));
    expect(trendChangePct(pts)).toBeCloseTo(10);
  });

  it('names correlation strength', () => {
    expect(correlationStrength(0.1)).toBe('NONE');
    expect(correlationStrength(-0.3)).toBe('WEAK');
    expect(correlationStrength(0.5)).toBe('MODERATE');
    expect(correlationStrength(-0.9)).toBe('STRONG');
  });
});
