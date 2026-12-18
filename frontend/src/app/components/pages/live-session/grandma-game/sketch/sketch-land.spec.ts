import { describe, expect, it } from 'vitest';

import { Course, EMPTY_COURSE, Terrain } from './sketch-course';
import { LAND_FROM_M, landAt, landHeight, landShapeAt } from './sketch-land';
import { LOOKS, Look } from './sketch-looks';

/** A straight road 6 km long through one country, on one kind of ground. */
function road(look: Look, terrain = Terrain.Open, branches: Course['branches'] = []): Course {
  return {
    ...EMPTY_COURSE,
    id: `${look.key}-${terrain}`,
    length: 6000,
    terrain: new Uint8Array(200).fill(terrain),
    branches,
    looks: [look],
    zones: [{ from: 0, look: 0 }],
    look,
  };
}

/** The highest land along the road at `lateral`, and the lowest. */
function range(course: Course, lateral: number): [number, number] {
  let [low, high] = [Infinity, 0];
  for (let d = 0; d < 6000; d += 7) {
    const h = landAt(course, d, lateral);
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  return [low, high];
}

describe('the lie of the land', () => {
  it('leaves the road and its verges level, and never goes below them', () => {
    const course = road(LOOKS.ardennes);
    for (let d = 0; d < 6000; d += 13) {
      for (const lateral of [0, 2, -LAND_FROM_M, LAND_FROM_M])
        expect(landAt(course, d, lateral)).toBe(0);
      for (const lateral of [-300, -40, -9, 9, 40, 300])
        expect(landAt(course, d, lateral)).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps the polder flat and rolls the Ardennes', () => {
    expect(range(road(LOOKS.polder), 80)).toEqual([0, 0]);
    const [low, high] = range(road(LOOKS.ardennes), 80);
    expect(high).toBeGreaterThan(8);
    expect(high - low).toBeGreaterThan(5);
  });

  it('keeps the side of the water level', () => {
    const lario = road(LOOKS.lario);
    const wet = LOOKS.lario.water!.side;
    expect(range(lario, wet * 60)).toEqual([0, 0]);
    expect(range(lario, -wet * 60)[1]).toBeGreaterThan(4);
  });

  it('is smooth along the road and across the fields', () => {
    const course = road(LOOKS.alpine, Terrain.Rock);
    for (let d = 100; d < 5900; d += 11)
      for (const lateral of [-150, -30, 12, 60, 220]) {
        const here = landAt(course, d, lateral);
        // Never a step: a metre along the road moves the land by less than a metre.
        expect(Math.abs(landAt(course, d + 1, lateral) - here)).toBeLessThan(1);
        expect(Math.abs(landAt(course, d, lateral + Math.sign(lateral)) - here)).toBeLessThan(2.5);
      }
  });

  it('stands a steep mountainside over the road in the mountains, on one side at a time', () => {
    const course = road(LOOKS.alpine, Terrain.Rock);
    let steepest = 0;
    let both = 0;
    for (let d = 0; d < 6000; d += 24) {
      const [left, right] = [landAt(course, d, -32), landAt(course, d, 32)];
      steepest = Math.max(steepest, left, right);
      if (left > 18 && right > 18) both++;
    }
    // More than twenty metres up within thirty of the road: steeper than one in one.
    expect(steepest).toBeGreaterThan(22);
    expect(both).toBe(0);
  });

  it('has a mountainside here and there in tall open country, none in gentle country', () => {
    const tall = (look: Look) => {
      const course = road(look);
      let count = 0;
      for (let d = 0; d < 6000; d += 24)
        if (Math.max(landShapeAt(course, d, -1).bank, landShapeAt(course, d, 1).bank) > 8) count++;
      return count / 250;
    };
    expect(tall(LOOKS.alpine)).toBeGreaterThan(0.08);
    expect(tall(LOOKS.alpine)).toBeLessThan(0.6);
    expect(tall(LOOKS.nord)).toBe(0);
  });

  it('lies level where a side road leaves', () => {
    const course = road(LOOKS.ardennes, Terrain.Open, [{ d: 3000, angle: 0.9 }]);
    for (let d = 2990; d <= 3080; d += 10) expect(landAt(course, d, 50)).toBe(0);
    expect(range(course, -50)[1]).toBeGreaterThan(5);
    expect(landAt(road(LOOKS.ardennes), 3040, 50)).toBeGreaterThan(0);
  });

  it('gives the same height to the same place', () => {
    const shape = { roll: 9, bank: 12 };
    expect(landHeight(shape, 1234, 1, 77)).toBe(landHeight(shape, 1234, 1, 77));
    expect(landHeight(shape, 1234, 1, 77)).not.toBe(landHeight(shape, 1234, -1, 77));
  });
});
