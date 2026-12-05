import { describe, expect, it } from 'vitest';
import { DecouplingAnalysis } from '../analysis/decoupling';
import { driftGeometry, signedPct, smoothPath } from './drift-chart.geometry';

function analysis(over: Partial<DecouplingAnalysis> = {}): DecouplingAnalysis {
  const points = Array.from({ length: 10 }, (_, i) => ({
    sec: 600 + i * 300,
    output: 200,
    hr: 140 + i,
    outputPct: 100,
    hrPct: ((140 + i) / 144) * 100,
  }));
  return {
    usePower: true,
    first: { output: 200, hr: 142, ef: 200 / 142 },
    second: { output: 200, hr: 147, ef: 200 / 147 },
    pct: 3.4,
    level: 'good',
    warmupSec: 360,
    cooldownSec: null,
    splitSec: 1950,
    endSec: 3600,
    sessionSec: 3600,
    steadySec: 3240,
    warmupDropSec: 360,
    cooldownDropSec: 0,
    gradeAdjusted: false,
    variability: 1.02,
    variable: false,
    baseOutput: 200,
    baseHr: 144,
    points,
    terrain: [],
    climbPerKm: null,
    ...over,
  };
}

describe('drift chart geometry', () => {
  it('puts both series on one axis, zero at their first-half average', () => {
    const g = driftGeometry(analysis(), 600, 240)!;
    const zero = g.yTicks.find((t) => t.zero)!;
    expect(zero.label).toBe('0');
    expect(zero.y).toBeCloseTo(g.ref);
    expect(g.yTicks.some((t) => t.label.startsWith('+'))).toBe(true);
    expect(g.terrain).toBeNull();
    expect(g.cooldownX).toBeNull();
  });

  it('marks the cool-down that was left out', () => {
    const g = driftGeometry(analysis({ cooldownSec: 3300, sessionSec: 3900 }), 600, 240)!;
    expect(g.cooldownX).toBeGreaterThan(g.splitX);
    expect(g.endX).toBeGreaterThan(g.cooldownX!);
  });

  it('draws the terrain of a run with real relief only', () => {
    const terrain = Array.from({ length: 50 }, (_, i) => ({ sec: i * 72, alt: 100 + i }));
    const run = analysis({ usePower: false, baseOutput: 3.5, terrain });
    const t = driftGeometry(run, 600, 240)!.terrain!;
    expect(t.area).toMatch(/^M.*Z$/);
    expect(t.ridge).not.toContain('Z');
    const flat = terrain.map((p) => ({ ...p, alt: 100 + (p.sec % 2) }));
    expect(driftGeometry({ ...run, terrain: flat }, 600, 240)!.terrain).toBeNull();
  });

  it('is skipped when there is no room or nothing to draw', () => {
    expect(driftGeometry(analysis(), 80, 240)).toBeNull();
    expect(driftGeometry(analysis({ points: [] }), 600, 240)).toBeNull();
  });

  it('draws smooth curves that never overshoot the samples', () => {
    const d = smoothPath([
      [0, 10],
      [10, 0],
      [20, 0],
      [30, 10],
    ]);
    expect(d.startsWith('M0.0,10.0C')).toBe(true);
    // Control points stay within the data's vertical range on the flat middle stretch.
    const ys = [...d.matchAll(/[ C](-?[\d.]+),(-?[\d.]+)/g)].map((m) => Number(m[2]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10);
    expect(
      smoothPath([
        [0, 1],
        [5, 2],
      ]),
    ).toBe('M0.0,1.0L5.0,2.0');
  });

  it('signs deviations', () => {
    expect(signedPct(4.6)).toBe('+5%');
    expect(signedPct(-2.2)).toBe('−2%');
    expect(signedPct(0.3)).toBe('0');
  });
});
