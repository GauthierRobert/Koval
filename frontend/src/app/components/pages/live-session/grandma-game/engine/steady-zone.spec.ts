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

  /** Steps a zone at 20 Hz with what `at(t)` gives, and returns the verdicts it gave. */
  const ride = (zone: SteadyZone, seconds: number, at: (t: number) => [number, number]) => {
    const seen = new Set<string>();
    for (let t = 0; t < seconds; t += 0.05) seen.add(zone.update(0.05, ...at(t)));
    return [...seen];
  };

  it.each([
    ['up, a trainer that takes 3 s', 120, 200, 3],
    ['up, a rider who takes 6 s', 110, 240, 6],
    ['down to the recovery', 240, 110, 4],
  ])('gives the time to come to a new target: %s', (_, from, to, rampS) => {
    const zone = new SteadyZone();
    ride(zone, 60, () => [from, from]);
    const power = (t: number) => from + (to - from) * Math.min(1, t / rampS);
    expect(ride(zone, 30, (t) => [power(t), to])).toEqual(['zone']);
  });

  it('still tells a rider who does not follow the new target', () => {
    const zone = new SteadyZone();
    ride(zone, 60, () => [120, 120]);
    let seconds = 0;
    while (zone.update(0.05, 120, 200) === 'zone' && seconds < 60) seconds += 0.05;
    // Fifteen seconds: legs shifting gears by hand need them, a trainer in ERG mode does not.
    expect(seconds).toBeGreaterThan(12);
    expect(seconds).toBeLessThan(17);
    expect(zone.update(0.05, 120, 200)).toBe('low');
  });

  it('gives the rider the time to get going when the ride starts', () => {
    const zone = new SteadyZone();
    // Clipping in: 0 W, then up to the target in ten seconds.
    const seen = ride(zone, 60, (t) => [Math.min(200, t * 20), 200]);
    expect(seen).toEqual(['zone']);
    // Someone who never starts pedalling is told after the same fifteen seconds.
    const idle = new SteadyZone();
    expect(ride(idle, 14, () => [0, 200])).toEqual(['zone']);
    expect(idle.update(2, 0, 200)).toBe('low');
  });

  it('does not take a ramp for a new target at every step', () => {
    const zone = new SteadyZone();
    // Target climbing 0.5 W a second, the rider 25 % under it all along.
    const seen = ride(zone, 120, (t) => [(150 + t / 2) * 0.75, 150 + t / 2]);
    expect(seen.at(-1)).toBe('low');
  });

  it('counts any effort as on target when there is none', () => {
    const zone = new SteadyZone();
    expect(zone.update(0.05, 0, 0)).toBe('zone');
    expect(zone.update(0.05, 400, 0)).toBe('zone');
  });
});
