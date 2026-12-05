import { describe, expect, it } from 'vitest';
import { DecouplingAnalysis } from '../analysis/decoupling';
import { driftGeometry, paceTicks } from './drift-chart.geometry';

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
    splitSec: 1950,
    endSec: 3600,
    baseOutput: 200,
    baseHr: 144,
    points,
    terrain: [],
    climbPerKm: null,
    ...over,
  };
}

describe('drift chart geometry', () => {
  it('lines both series up on their first-half average', () => {
    const g = driftGeometry(analysis(), 600, 240)!;
    // 200 W and 144 bpm are the averages: both sit on the reference line.
    const w200 = g.outTicks.find((t) => t.label === '200');
    expect(w200?.y).toBeCloseTo(g.ref);
    expect(g.hrTicks.length).toBeGreaterThan(1);
    expect(g.terrain).toBeNull();
  });

  it('draws the terrain of a run with real relief only', () => {
    const terrain = Array.from({ length: 50 }, (_, i) => ({ sec: i * 72, alt: 100 + i }));
    const run = analysis({ usePower: false, baseOutput: 3.5, terrain });
    expect(driftGeometry(run, 600, 240)!.terrain).toMatch(/^M.*Z$/);
    const flat = terrain.map((p) => ({ ...p, alt: 100 + (p.sec % 2) }));
    expect(driftGeometry({ ...run, terrain: flat }, 600, 240)!.terrain).toBeNull();
  });

  it('is skipped when there is no room or nothing to draw', () => {
    expect(driftGeometry(analysis(), 80, 240)).toBeNull();
    expect(driftGeometry(analysis({ points: [] }), 600, 240)).toBeNull();
  });

  it('labels the pace axis with round paces, faster ones higher', () => {
    // 3.5 m/s ≈ 4:46 /km; 90–110 % covers roughly 4:20 to 5:17, labelled every 15 s.
    const ticks = paceTicks(3.5, 90, 110);
    expect(ticks.map((t) => t.label)).toEqual(['4:30', '4:45', '5:00', '5:15']);
    expect(ticks[0].pct).toBeGreaterThan(ticks[1].pct);
  });
});
