import { describe, expect, it } from 'vitest';
import { BRANCH_M, Course, ROAD_HALF_M } from './sketch-course';
import { LOOKS } from './sketch-looks';
import { branchReach, branchStart, nextLand, sunPlace } from './sketch-renderer';

describe('side roads', () => {
  it('start where their edge crosses the edge of the road they leave', () => {
    // Square to the road: the middle of the side road starts at the main road's edge.
    expect(branchStart(Math.PI / 2, 0)).toBeCloseTo(ROAD_HALF_M, 5);
    expect(branchStart(-Math.PI / 2, 0)).toBeCloseTo(ROAD_HALF_M, 5);
    // At 45 degrees to the right, its right edge leaves the main road before its left edge.
    const left = branchStart(Math.PI / 4, -2);
    const right = branchStart(Math.PI / 4, 2);
    expect(left).toBeGreaterThan(right);
    expect(right).toBeGreaterThanOrEqual(0);
    // All but straight on: one road for a long way, nothing to work out.
    expect(branchStart(0.01, 0)).toBe(0);
  });

  it('are drawn to their full length, except what would be behind the lens', () => {
    expect(branchReach({ d: 0, angle: Math.PI / 3 }, 40)).toBe(BRANCH_M);
    // Turning back toward the camera from 23 m ahead: 20 m of it at most.
    const back = branchReach({ d: 0, angle: Math.PI }, 23);
    expect(back).toBeCloseTo(20, 5);
    // Too little left to be worth drawing.
    expect(branchReach({ d: 0, angle: Math.PI }, 5)).toBe(0);
  });
});

describe('nextLand', () => {
  const course = (zones: Course['zones']): Course =>
    ({ looks: [LOOKS.toscana, LOOKS.riviera], zones }) as unknown as Course;

  it('names the country ahead once its border is near', () => {
    const c = course([
      { from: 0, look: 0 },
      { from: 5000, look: 1 },
    ]);
    expect(nextLand(c, 1000, LOOKS.toscana)).toBeNull();
    expect(nextLand(c, 4200, LOOKS.toscana)).toBe(LOOKS.riviera);
    // Across the border the land under the wheels is the new one: nothing to prepare.
    expect(nextLand(c, 5100, LOOKS.riviera)).toBeNull();
  });

  it('ignores a change of ground within the same country', () => {
    const c = course([
      { from: 0, look: 0 },
      { from: 300, look: 0 },
    ]);
    expect(nextLand(c, 0, LOOKS.toscana)).toBeNull();
  });
});

describe('sunPlace', () => {
  it('leaves the sun where the light puts it under an open sky', () => {
    expect(sunPlace(154, 130, 0, 307)).toEqual({ y: 154, size: 130 });
    // Already clear of the cards.
    expect(sunPlace(260, 54, 138, 300)).toEqual({ y: 260, size: 54 });
  });

  it('brings it down from under the cards of an upright phone, whole', () => {
    expect(sunPlace(114, 54, 138, 227)).toEqual({ y: 192, size: 54 });
  });

  it('makes it smaller, a quarter behind the skyline, where the sky is a thin band', () => {
    const { y, size } = sunPlace(64, 54, 96, 128);
    expect(size).toBeCloseTo(42.67, 1);
    expect(y - size).toBeCloseTo(96, 5);
    expect(y).toBeCloseTo(128 + size / 4, 5);
    // Never less than 60 % of itself, even with no band at all.
    expect(sunPlace(64, 54, 120, 124).size).toBeCloseTo(32.4, 5);
  });
});
