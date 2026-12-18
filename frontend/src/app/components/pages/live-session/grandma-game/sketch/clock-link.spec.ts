import { describe, expect, it } from 'vitest';
import { ClockLink } from './clock-link';

/** Reports every 50 ms, each `transit(i)` ms on the way, with the page clock `skew` ms ahead. */
function carried(skew: number, transit: (i: number) => number, count = 200): number[] {
  const link = new ClockLink();
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const sent = 1000 + i * 50;
    const arrived = sent + transit(i);
    out.push(arrived - link.local(sent + skew, arrived));
  }
  return out;
}

describe('ClockLink', () => {
  it('leaves stamps alone when the clocks agree and delivery is instant', () => {
    expect(carried(0, () => 0).every((c) => c === 0)).toBe(true);
  });

  it('carries a report that waited behind a frame by the time it waited', () => {
    const waits = carried(0, (i) => (i % 7 === 3 ? 9 : 0.2));
    expect(waits[1]).toBeCloseTo(0, 5);
    expect(waits[3]).toBeCloseTo(8.8, 5);
  });

  it('takes out a page clock that runs ahead: the riders are not held still', () => {
    const waits = carried(400, (i) => (i % 5 === 0 ? 6 : 1));
    expect(Math.min(...waits)).toBeCloseTo(0, 5);
    expect(Math.max(...waits)).toBeLessThanOrEqual(5.001);
  });

  it('takes out a page clock that runs behind: the riders are not thrown ahead', () => {
    const waits = carried(-2500, () => 1);
    expect(waits.every((c) => Math.abs(c) < 0.001)).toBe(true);
  });

  it('follows a clock that changes during the ride', () => {
    const link = new ClockLink();
    let last = 0;
    for (let i = 0; i < 300; i++) {
      const sent = i * 50;
      const skew = i < 100 ? 0 : -800;
      last = sent + 1 - link.local(sent + skew, sent + 1);
    }
    expect(last).toBeCloseTo(0, 5);
  });

  it('falls back on the arrival time for a stamp that is not a number', () => {
    expect(new ClockLink().local(Number.NaN, 1234)).toBe(1234);
  });
});
