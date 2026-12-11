import { describe, expect, it } from 'vitest';
import { ZoneStreak } from './zone-streak';

function ride(streak: ZoneStreak, seconds: number, zone: 'zone' | 'low', hasTarget = true) {
  const levels: number[] = [];
  for (let t = 0; t < seconds; t += 0.5) {
    const level = streak.update(0.5, zone, hasTarget);
    if (level) levels.push(level);
  }
  return levels;
}

describe('ZoneStreak', () => {
  it('doubles then triples the cookies as the streak grows', () => {
    const streak = new ZoneStreak();
    expect(ride(streak, 200, 'zone')).toEqual([2, 3]);
    expect(streak.multiplier).toBe(3);
    expect(streak.status.progress).toBe(1);
  });

  it('forgives a short dip but not a long one', () => {
    const streak = new ZoneStreak();
    ride(streak, 60, 'zone');
    ride(streak, 3, 'low');
    expect(streak.multiplier).toBe(2);
    ride(streak, 6, 'low');
    expect(streak.multiplier).toBe(1);
    expect(streak.best).toBeGreaterThanOrEqual(60);
  });

  it('has no streak on a free ride', () => {
    const streak = new ZoneStreak();
    expect(ride(streak, 300, 'zone', false)).toEqual([]);
    expect(streak.multiplier).toBe(1);
  });

  it('reports progress towards the next level', () => {
    const streak = new ZoneStreak();
    ride(streak, 22.5, 'zone');
    expect(streak.status.progress).toBeCloseTo(0.5, 1);
  });
});
