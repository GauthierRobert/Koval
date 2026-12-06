import { describe, expect, it } from 'vitest';
import { PacingSegment } from '../../../services/pacing.service';
import { buildTerrainSections, formatPace, parsePaceSeconds } from './pacing-terrain-sections';

/** Builds a course from [length m, gradient %] stretches, cut into fixed-length segments. */
function course(
  stretches: [number, number][],
  segLength = 200,
  extra: (i: number, gradient: number) => Partial<PacingSegment> = (_, g) => ({
    targetPower: 200 + g * 10,
  }),
): PacingSegment[] {
  const segments: PacingSegment[] = [];
  let distance = 0;
  let elevation = 100;
  for (const [length, gradient] of stretches) {
    for (let d = 0; d < length; d += segLength) {
      segments.push({
        startDistance: distance,
        endDistance: distance + segLength,
        discipline: 'BIKE',
        estimatedSegmentTime: 30,
        cumulativeFatigue: 0,
        gradient,
        elevation,
        ...extra(segments.length, gradient),
      });
      distance += segLength;
      elevation += (gradient / 100) * segLength;
    }
  }
  return segments;
}

describe('buildTerrainSections', () => {
  const hilly = course([
    [10000, 0],
    [5000, 6],
    [5000, -4],
    [4000, 0.5],
  ]);

  it('averages the head/tail wind over each section, by distance', () => {
    const windy = course([[4000, 0]], 200, (i) => ({
      targetPower: 200,
      headwindKmh: i < 10 ? 10 : -6,
    }));
    const [only] = buildTerrainSections(windy, 'BIKE', 'coarse');
    expect(only.headwindKmh).toBe(2);
    expect(buildTerrainSections(hilly, 'BIKE', 'normal')[0].headwindKmh).toBeUndefined();
  });

  it('splits the course where the terrain changes', () => {
    const sections = buildTerrainSections(hilly, 'BIKE', 'normal');
    expect(sections.map((s) => s.kind)).toEqual(['rolling', 'climb', 'descent', 'rolling']);
    expect(sections[1].steep).toBe(true);
    expect(sections[2].steep).toBe(false);
    expect(sections.map((s) => s.index)).toEqual([1, 2, 3, 4]);
  });

  it('covers every segment exactly once', () => {
    const sections = buildTerrainSections(hilly, 'BIKE', 'fine');
    expect(sections[0].segmentStart).toBe(0);
    expect(sections[sections.length - 1].segmentEnd).toBe(hilly.length - 1);
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i].segmentStart).toBe(sections[i - 1].segmentEnd + 1);
    }
  });

  it('absorbs a short bump into the surrounding section', () => {
    const bumpy = course([
      [6000, 0],
      [400, 8],
      [6000, 0],
    ]);
    const sections = buildTerrainSections(bumpy, 'BIKE', 'normal');
    expect(sections).toHaveLength(1);
    expect(sections[0].kind).toBe('rolling');
  });

  it('joins a short dip past a summit to the flat after it, not to the climb', () => {
    const summit = course([
      [3000, 0],
      [15000, 6],
      [800, -4],
      [5000, 1],
    ]);
    for (const detail of ['coarse', 'normal', 'fine'] as const) {
      const sections = buildTerrainSections(summit, 'BIKE', detail);
      const climb = sections.find((s) => s.kind === 'climb')!;
      expect(climb.elevationLoss).toBe(0);
      expect(climb.endDistance).toBeLessThanOrEqual(18000 + 400);
    }
  });

  it('gives fewer sections at a coarser detail', () => {
    const rolling = course([
      [3000, 0],
      [1500, 4],
      [1500, -4],
      [3000, 0],
      [1500, 4],
      [1500, -4],
    ]);
    const fine = buildTerrainSections(rolling, 'BIKE', 'fine').length;
    const coarse = buildTerrainSections(rolling, 'BIKE', 'coarse').length;
    expect(coarse).toBeLessThan(fine);
  });

  it('summarizes power, time, climbing and feeds', () => {
    const segments = course([
      [2000, 0],
      [2000, 5],
    ]);
    segments[12].nutritionSuggestion = 'Gel';
    const [flat, climb] = buildTerrainSections(segments, 'BIKE', 'fine');

    expect(flat.targetPower).toBe(200);
    expect(climb.targetPower).toBe(250);
    expect(climb.powerLow).toBe(250);
    expect(climb.elevationGain).toBe(100);
    expect(climb.totalTime).toBe(300);
    expect(climb.clockAtEnd).toBe(600);
    expect(climb.meanSpeedKmh).toBeCloseTo(24);
    expect(climb.feeds).toEqual([{ distance: 2400, suggestion: 'Gel' }]);
  });

  it('uses pace for running', () => {
    const run = course([[3000, 0]], 50, () => ({ targetPace: '4:30 /km' }));
    run.forEach((s) => (s.estimatedSegmentTime = 13.5));
    const [section] = buildTerrainSections(run, 'RUN', 'normal');
    expect(section.targetPower).toBeUndefined();
    expect(section.paceSecPerKm).toBeCloseTo(270);
    expect(section.paceFast).toBe(270);
  });

  it('returns nothing for an empty plan', () => {
    expect(buildTerrainSections([], 'BIKE', 'normal')).toEqual([]);
  });
});

describe('pace helpers', () => {
  it('parses and formats paces', () => {
    expect(parsePaceSeconds('4:05 /km')).toBe(245);
    expect(parsePaceSeconds(undefined)).toBeNull();
    expect(formatPace(245.4)).toBe('4:05');
  });
});
