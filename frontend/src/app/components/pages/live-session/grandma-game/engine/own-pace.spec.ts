import { describe, expect, it } from 'vitest';
import { OwnPace } from './own-pace';

describe('OwnPace', () => {
  it('settles on the power the rider holds', () => {
    const pace = new OwnPace();
    let watts = 0;
    for (let t = 0; t < 300; t += 0.5) watts = pace.update(0.5, 180, false);
    expect(watts).toBeGreaterThan(175);
    expect(watts).toBeLessThanOrEqual(180);
  });

  it('has none for a rider rolling along', () => {
    const pace = new OwnPace();
    let watts = 0;
    for (let t = 0; t < 300; t += 0.5) watts = pace.update(0.5, 25, false);
    expect(watts).toBe(0);
  });

  it('keeps the pace of before an attack while she is up the road', () => {
    const pace = new OwnPace();
    for (let t = 0; t < 300; t += 0.5) pace.update(0.5, 200, false);
    let held = 0;
    // The rider gives up: what she asks for does not come down with them.
    for (let t = 0; t < 60; t += 0.5) held = pace.update(0.5, 80, true);
    expect(held).toBeGreaterThan(195);
    // Once she is back, the pace is the rider's own again.
    expect(pace.update(0.5, 80, false)).toBeLessThan(140);
  });
});
