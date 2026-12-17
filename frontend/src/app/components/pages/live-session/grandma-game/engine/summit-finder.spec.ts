import { describe, expect, it } from 'vitest';
import { SummitFinder, SummitRoad } from './summit-finder';

/** A road that climbs at 5 % from 1 km to 3 km and is flat on either side. */
function hill(): SummitRoad & { reads: number } {
  const z = (d: number) => Math.min(100, Math.max(0, (d - 1000) * 0.05));
  return {
    end: 6000,
    reads: 0,
    gradientAt: (d) => (d >= 1000 && d < 3000 ? 0.05 : 0),
    elevationAt(d) {
      this.reads++;
      return z(d);
    },
  };
}

describe('SummitFinder', () => {
  it('tells how far the top of the climb is, and nothing on the flat', () => {
    const finder = new SummitFinder(hill());
    expect(finder.ahead(500)).toBeNull();
    expect(finder.ahead(2000)).toBeCloseTo(1000, -2);
    expect(finder.ahead(3500)).toBeNull();
  });

  it('counts down between two scans of the road', () => {
    const road = hill();
    const finder = new SummitFinder(road);
    const first = finder.ahead(2000)!;
    const reads = road.reads;
    expect(finder.ahead(2010)).toBeCloseTo(first - 10, 5);
    expect(road.reads).toBe(reads);
    finder.ahead(2030);
    expect(road.reads).toBeGreaterThan(reads);
  });

  it('stops at the end of the road built so far', () => {
    const road = { ...hill(), end: 2500 };
    expect(new SummitFinder(road).ahead(2000)).toBeLessThanOrEqual(500);
  });
});
