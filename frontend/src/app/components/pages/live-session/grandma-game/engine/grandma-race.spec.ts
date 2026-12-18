import { describe, expect, it } from 'vitest';
import {
  initialRaceState,
  leadOf,
  MAX_LEAD,
  powerZone,
  RaceState,
  RaceTrack,
  RaceWorld,
  SIDE_BY_SIDE,
  stepRace,
} from './grandma-race';
import { EventEffects, NO_EFFECTS } from './race-events';

const flat = (gradient = 0): RaceTrack => ({
  gradientAt: () => gradient,
  elevationAt: (d) => d * gradient,
});

const world = (track = flat(), effects: EventEffects = NO_EFFECTS): RaceWorld => ({
  track,
  rider: { massKg: 83, cda: 0.32, crr: 0.004 },
  effects,
  surfaceAt: () => 1,
});

function ride(
  state: RaceState,
  seconds: number,
  powerW: number,
  w = world(),
  targetW = 200,
): RaceState {
  let s = state;
  for (let t = 0; t < seconds; t += 0.1)
    s = stepRace(s, 0.1, { powerW, targetW, paused: false }, w);
  return s;
}

describe('powerZone', () => {
  it('classifies power relative to the target', () => {
    expect(powerZone(100, 200)).toBe('low');
    expect(powerZone(159, 200)).toBe('low');
    expect(powerZone(170, 200)).toBe('close');
    // A hair under the target is on it: power meters disagree by more than that.
    expect(powerZone(180, 200)).toBe('zone');
    expect(powerZone(200, 200)).toBe('zone');
    expect(powerZone(230, 200)).toBe('zone');
    expect(powerZone(240, 200)).toBe('over');
    expect(powerZone(0, 0)).toBe('zone');
  });
});

describe('stepRace', () => {
  it('reaches a realistic flat speed at 200 W', () => {
    const s = ride(initialRaceState(), 60, 200);
    expect(s.riderSpeed * 3.6).toBeGreaterThan(30);
    expect(s.riderSpeed * 3.6).toBeLessThan(36);
  });

  it('is much slower on an 8% climb', () => {
    const s = ride(initialRaceState(), 60, 200, world(flat(0.08)));
    expect(s.riderSpeed * 3.6).toBeLessThan(12);
    expect(s.climbed).toBeGreaterThan(10);
  });

  it('keeps grandma side by side while the rider holds the target', () => {
    const s = ride(initialRaceState(), 120, 200);
    expect(Math.abs(leadOf(s))).toBeLessThanOrEqual(SIDE_BY_SIDE);
    expect(s.inZoneSeconds).toBeGreaterThan(119);
    expect(s.togetherSeconds).toBeGreaterThan(119);
    expect(s.mood).toBe('together');
  });

  it('rolls ahead and waits when power fades, never further than MAX_LEAD', () => {
    const s = ride(initialRaceState(), 120, 100);
    expect(leadOf(s)).toBeGreaterThan(SIDE_BY_SIDE);
    expect(leadOf(s)).toBeLessThanOrEqual(MAX_LEAD);
    expect(s.mood).toBe('waiting');
  });

  it('comes back beside the rider and flags the regroup', () => {
    let s = ride(initialRaceState(), 60, 100);
    let regrouped = false;
    for (let t = 0; t < 60 && !regrouped; t += 0.1) {
      s = stepRace(s, 0.1, { powerW: 200, targetW: 200, paused: false }, world());
      regrouped = s.justRegrouped;
    }
    expect(regrouped).toBe(true);
    expect(Math.abs(leadOf(s))).toBeLessThanOrEqual(SIDE_BY_SIDE);
  });

  it('fires the rockets to stay with a rider way over target, never dropping behind', () => {
    const s = ride(initialRaceState(), 30, 300);
    expect(s.mood).toBe('boosting');
    expect(s.rocket).toBe(1);
    expect(leadOf(s)).toBeGreaterThan(-SIDE_BY_SIDE);
  });

  it('only lets a mishap leave her just behind the rider', () => {
    const puncture = { ...NO_EFFECTS, grandmaPowerFactor: 0 };
    const s = ride(initialRaceState(), 30, 200, world(flat(), puncture));
    expect(leadOf(s)).toBeLessThan(0);
    expect(leadOf(s)).toBeGreaterThanOrEqual(-SIDE_BY_SIDE);
  });

  it('freezes while the workout is paused', () => {
    const moving = ride(initialRaceState(), 10, 200);
    const paused = stepRace(moving, 1, { powerW: 200, targetW: 200, paused: true }, world());
    expect(paused.riderDist).toBe(moving.riderDist);
    expect(paused.riderSpeed).toBe(0);
  });

  it('does not stop anyone on a step of no time at all', () => {
    const moving = ride(initialRaceState(), 30, 200, world(), 200);
    const same = stepRace(moving, 0, { powerW: 200, targetW: 200, paused: false }, world());
    expect(same.riderSpeed).toBe(moving.riderSpeed);
    expect(same.riderDist).toBe(moving.riderDist);
  });

  it('does not count sitting still as riding with grandma, target or not', () => {
    // A free ride left at 0 W: she is beside you, and nobody is riding.
    const idle = ride(initialRaceState(), 120, 0, world(), 0);
    expect(idle.togetherSeconds).toBe(0);
    expect(idle.inZoneSeconds).toBe(0);
    const riding = ride(initialRaceState(), 120, 150, world(), 0);
    expect(riding.togetherSeconds).toBeGreaterThan(100);
  });

  it('keeps the time she attacks out of the time side by side', () => {
    const w = { ...world(), leadOverride: 25, attackRockets: false };
    const chased = ride(initialRaceState(), 30, 200, w, 200);
    expect(chased.chaseSeconds).toBeCloseTo(30, 1);
    expect(chased.togetherSeconds).toBe(0);
  });

  it('rides by the zone it is given, when one is', () => {
    const w = { ...world(), zone: 'low' as const };
    const s = ride(initialRaceState(), 60, 200, w, 200);
    expect(s.zone).toBe('low');
    expect(leadOf(s)).toBeGreaterThan(SIDE_BY_SIDE);
  });
});
