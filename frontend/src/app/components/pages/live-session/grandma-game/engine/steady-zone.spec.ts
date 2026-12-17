import { describe, expect, it } from 'vitest';
import { SeededRandom } from './seeded-random';
import { SteadyZone } from './steady-zone';

describe('SteadyZone', () => {
  it('follows a real change of effort within a few seconds', () => {
    const zone = new SteadyZone();
    for (let t = 0; t < 10; t += 0.05) zone.update(0.05, 200, 200);
    let seconds = 0;
    while (zone.update(0.05, 120, 200) !== 'low' && seconds < 30) seconds += 0.05;
    expect(seconds).toBeGreaterThan(1);
    expect(seconds).toBeLessThan(8);
  });

  it('does not flip on a trainer whose watts jump about the target', () => {
    const rng = new SeededRandom(4);
    const zone = new SteadyZone();
    let flips = 0;
    let last = zone.update(0.05, 192, 200);
    let power = 192;
    for (let step = 0; step < 20 * 600; step++) {
      // A new reading every second, 96 % of the target give or take 4 %.
      if (step % 20 === 0) power = 200 * (0.96 + (rng.next() - 0.5) * 0.14);
      const now = zone.update(0.05, power, 200);
      if (now !== last) flips++;
      last = now;
    }
    // The raw samples cross the 95 % edge a few hundred times in these ten minutes.
    expect(flips).toBeLessThan(40);
  });

  it('counts any effort as on target when there is none', () => {
    const zone = new SteadyZone();
    expect(zone.update(0.05, 0, 0)).toBe('zone');
    expect(zone.update(0.05, 400, 0)).toBe('zone');
  });
});
