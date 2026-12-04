import { describe, expect, it } from 'vitest';
import {
  initialRaceState,
  MAX_OVERTAKES,
  powerZone,
  RaceState,
  START_GAP,
  stepRace,
} from './grandma-race';

function ride(state: RaceState, seconds: number, power: number, target = 200): RaceState {
  let s = state;
  for (let t = 0; t < seconds; t += 0.1) s = stepRace(s, 0.1, power, target);
  return s;
}

describe('powerZone', () => {
  it('classifies power relative to the target', () => {
    expect(powerZone(100, 200)).toBe('low');
    expect(powerZone(180, 200)).toBe('close');
    expect(powerZone(200, 200)).toBe('zone');
    expect(powerZone(230, 200)).toBe('zone');
    expect(powerZone(240, 200)).toBe('over');
  });

  it('treats a zero target as in zone', () => {
    expect(powerZone(0, 0)).toBe('zone');
  });
});

describe('stepRace', () => {
  it('pulls away from grandma while in the zone and counts zone time', () => {
    const s = ride(initialRaceState(), 2, 200);
    expect(s.gap).toBeGreaterThan(START_GAP);
    expect(s.inZoneSeconds).toBeCloseTo(2, 0);
    expect(s.mood).toBe('cruising');
  });

  it('lets grandma catch up when power is too low', () => {
    const s = ride(initialRaceState(), 1, 100);
    expect(s.gap).toBeLessThan(START_GAP);
    expect(s.mood).toBe('chasing');
  });

  it('fires the rockets when the rider goes way over target', () => {
    const s = ride(initialRaceState(), 1, 300);
    expect(s.mood).toBe('boosting');
    expect(s.gap).toBeLessThan(START_GAP);
  });

  it('counts an overtake and resets the gap', () => {
    const s = ride(initialRaceState(), 4, 0);
    expect(s.overtakes).toBe(1);
    expect(s.gap).toBeGreaterThan(0);
  });

  it('ends the game after the maximum number of overtakes', () => {
    const s = ride(initialRaceState(), 30, 0);
    expect(s.overtakes).toBe(MAX_OVERTAKES);
    expect(s.gameOver).toBe(true);
    expect(s.mood).toBe('beaten');
    expect(stepRace(s, 1, 0, 200)).toMatchObject({ overtakes: MAX_OVERTAKES, gameOver: true });
  });
});
