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

const flat = (length = 10_000, gradient = 0): RaceTrack => ({
  length,
  loop: true,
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
    expect(powerZone(180, 200)).toBe('close');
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
    const s = ride(initialRaceState(), 60, 200, world(flat(10_000, 0.08)));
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

  it('counts laps and keeps grandma beside the rider across the line', () => {
    const w = world(flat(500));
    const s = ride(initialRaceState(), 90, 250, w, 250);
    expect(s.lap).toBeGreaterThan(1);
    expect(s.riderDist).toBeLessThan(500);
    expect(Math.abs(leadOf(s))).toBeLessThanOrEqual(SIDE_BY_SIDE);
  });
});
