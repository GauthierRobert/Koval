import { describe, expect, it } from 'vitest';
import { ZoneStreak } from './zone-streak';

function ride(streak: ZoneStreak, seconds: number, zone: 'zone' | 'low' | 'over') {
  for (let t = 0; t < seconds; t += 0.5) streak.update(0.5, zone);
}

describe('ZoneStreak', () => {
  it('counts the seconds on target in a row', () => {
    const streak = new ZoneStreak();
    ride(streak, 200, 'zone');
    expect(streak.seconds).toBeCloseTo(200, 5);
    expect(streak.best).toBeCloseTo(200, 5);
  });

  it('forgives a short dip but not a long one', () => {
    const streak = new ZoneStreak();
    ride(streak, 60, 'zone');
    ride(streak, 3, 'low');
    expect(streak.seconds).toBeGreaterThanOrEqual(60);
    ride(streak, 6, 'low');
    expect(streak.seconds).toBe(0);
    expect(streak.best).toBeGreaterThanOrEqual(60);
  });

  it('does not count riding well over the target', () => {
    const streak = new ZoneStreak();
    ride(streak, 60, 'zone');
    ride(streak, 10, 'over');
    expect(streak.seconds).toBe(0);
    expect(streak.best).toBeCloseTo(60, 5);
  });
});
