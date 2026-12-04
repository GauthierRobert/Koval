import { describe, expect, it } from 'vitest';
import {
  gapOf,
  initialRaceState,
  MAX_GAP,
  MAX_OVERTAKES,
  powerZone,
  RaceState,
  RaceTrack,
  RaceWorld,
  rematch,
  START_GAP,
  stepRace,
} from './grandma-race';
import { NO_EFFECTS } from './race-events';

const flat = (length = 10_000, gradient = 0): RaceTrack => ({
  length,
  loop: true,
  gradientAt: () => gradient,
  elevationAt: (d) => d * gradient,
});

const world = (track = flat()): RaceWorld => ({
  track,
  rider: { massKg: 83, cda: 0.32, crr: 0.004 },
  grandma: { massKg: 83, cda: 0.32, crr: 0.004 },
  effects: NO_EFFECTS,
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

  it('pulls away from grandma while in the zone and counts zone time', () => {
    const s = ride(initialRaceState(), 120, 200);
    expect(gapOf(s)).toBeGreaterThan(START_GAP);
    expect(s.inZoneSeconds).toBeGreaterThan(119);
    expect(s.mood).toBe('cruising');
  });

  it('never lets the rider escape further than MAX_GAP', () => {
    const s = ride(initialRaceState(), 900, 200);
    expect(gapOf(s)).toBeLessThanOrEqual(MAX_GAP + 0.01);
  });

  it('lets grandma ride past when power fades, then respawns her behind', () => {
    let s = ride(initialRaceState(), 30, 200);
    let overtook = false;
    for (let t = 0; t < 300 && !overtook; t += 0.1) {
      s = stepRace(s, 0.1, { powerW: 100, targetW: 200, paused: false }, world());
      overtook = s.justOvertook;
    }
    expect(overtook).toBe(true);
    expect(s.overtakes).toBe(1);
    expect(gapOf(s)).toBeGreaterThan(0);
    expect(s.mood).toBe('chasing');
  });

  it('fires the rockets when the rider goes way over target', () => {
    const s = ride(initialRaceState(), 5, 300);
    expect(s.mood).toBe('boosting');
    expect(s.rocket).toBe(1);
  });

  it('ends the game after the maximum number of overtakes and supports a rematch', () => {
    const s = ride(initialRaceState(), 1200, 60);
    expect(s.overtakes).toBe(MAX_OVERTAKES);
    expect(s.gameOver).toBe(true);
    expect(s.mood).toBe('beaten');
    const again = rematch(s);
    expect(again.gameOver).toBe(false);
    expect(again.overtakes).toBe(0);
    expect(again.riderDist).toBe(s.riderDist);
  });

  it('freezes while the workout is paused', () => {
    const moving = ride(initialRaceState(), 10, 200);
    const paused = stepRace(moving, 1, { powerW: 200, targetW: 200, paused: true }, world());
    expect(paused.riderDist).toBe(moving.riderDist);
    expect(paused.riderSpeed).toBe(0);
  });

  it('counts laps and keeps the gap across the line', () => {
    const w = world(flat(500));
    const s = ride(initialRaceState(), 90, 250, w, 250);
    expect(s.lap).toBeGreaterThan(1);
    expect(s.riderDist).toBeLessThan(500);
    expect(gapOf(s)).toBeGreaterThan(0);
  });
});
