import { describe, expect, it } from 'vitest';
import type { PowerZone } from './grandma-race';
import { ATTACK_GAP_M, AttackDirector, CHASE_S } from './grandma-attack';

/** Rides `seconds` in one zone; returns what happened and the last lead. */
function ride(director: AttackDirector, from: number, seconds: number, zone: PowerZone) {
  const seen = { started: false, caught: false, escaped: false, rockets: false };
  let lead = 0;
  for (let t = 0; t < seconds; t += 0.1) {
    const u = director.update(0.1, from + t, zone, true, lead);
    if (u.lead !== null) lead = u.lead;
    seen.started ||= u.started;
    seen.caught ||= u.caught;
    seen.escaped ||= u.escaped;
    seen.rockets ||= u.rockets;
  }
  return { ...seen, lead };
}

describe('AttackDirector', () => {
  it('attacks only after a while of steady riding on target', () => {
    const director = new AttackDirector(1);
    expect(ride(director, 0, 140, 'zone').started).toBe(false);
    const later = ride(director, 140, 200, 'zone');
    expect(later.started).toBe(true);
    expect(later.rockets).toBe(true);
  });

  it('never attacks a rider who fades or rides without a target', () => {
    const fading = new AttackDirector(2);
    expect(ride(fading, 0, 900, 'low').started).toBe(false);
    const free = new AttackDirector(2);
    for (let t = 0; t < 900; t += 0.5)
      expect(free.update(0.5, t, 'zone', false, 0).started).toBe(false);
  });

  it('opens a gap, then holding the target catches her', () => {
    const director = new AttackDirector(3);
    let t = 0;
    while (director.status.phase === 'idle' && t < 600) {
      director.update(0.1, t, 'zone', true, 0);
      t += 0.1;
    }
    ride(director, t, 4.5, 'zone');
    expect(director.status.phase).toBe('chase');
    expect(director.status.gap).toBeGreaterThan(ATTACK_GAP_M - 6);
    // A chase the rider sees: half a minute in she is still up the road, closer.
    expect(ride(director, t + 5, 30, 'zone').caught).toBe(false);
    expect(director.status.gap).toBeLessThan(ATTACK_GAP_M / 2);
    expect(ride(director, t + 35, 25, 'zone').caught).toBe(true);
    expect(director.status.phase).toBe('idle');
  });

  it('lets her escape when the rider fades, and over-target does not close faster', () => {
    const run = (zone: PowerZone) => {
      const d = new AttackDirector(4);
      let t = 0;
      while (d.status.phase === 'idle' && t < 600) {
        d.update(0.1, t, 'zone', true, 0);
        t += 0.1;
      }
      ride(d, t, 5, 'zone');
      ride(d, t + 5, 10, zone);
      return d.status.gap;
    };
    expect(run('over')).toBeCloseTo(run('zone'), 5);
    const d = new AttackDirector(5);
    let t = 0;
    while (d.status.phase === 'idle' && t < 600) {
      d.update(0.1, t, 'zone', true, 0);
      t += 0.1;
    }
    expect(ride(d, t, CHASE_S + 10, 'low').escaped).toBe(true);
  });
});
