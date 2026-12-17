import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONDITIONS,
  RiderBody,
  steadySpeed,
  stepSpeed,
  WALKING_SPEED_MS,
  walkingSpeed,
} from './cycling-physics';

const rider: RiderBody = { massKg: 83, cda: 0.32, crr: 0.004 };
const kmh = (ms: number) => ms * 3.6;

describe('cycling physics', () => {
  it('matches well-known speeds', () => {
    const flat250 = kmh(steadySpeed(250, rider, DEFAULT_CONDITIONS));
    expect(flat250).toBeGreaterThan(35);
    expect(flat250).toBeLessThan(39);
    expect(kmh(steadySpeed(250, rider, { ...DEFAULT_CONDITIONS, gradient: 0.07 }))).toBeGreaterThan(
      12,
    );
    expect(kmh(steadySpeed(250, rider, { ...DEFAULT_CONDITIONS, gradient: 0.07 }))).toBeLessThan(
      15.5,
    );
  });

  it('coasts fast downhill without pedalling', () => {
    expect(kmh(steadySpeed(0, rider, { ...DEFAULT_CONDITIONS, gradient: -0.06 }))).toBeGreaterThan(
      45,
    );
  });

  it('goes faster with a tailwind or while drafting', () => {
    const base = steadySpeed(200, rider, DEFAULT_CONDITIONS);
    expect(steadySpeed(200, rider, { ...DEFAULT_CONDITIONS, windMs: 4 })).toBeGreaterThan(base);
    expect(steadySpeed(200, rider, { ...DEFAULT_CONDITIONS, dragFactor: 0.6 })).toBeGreaterThan(
      base,
    );
    expect(steadySpeed(200, rider, { ...DEFAULT_CONDITIONS, rollingFactor: 2.5 })).toBeLessThan(
      base,
    );
  });

  it('accelerates progressively towards the steady speed', () => {
    let v = 0;
    for (let t = 0; t < 2; t += 0.1) v = stepSpeed(v, 300, 0.1, rider, DEFAULT_CONDITIONS);
    const target = steadySpeed(300, rider, DEFAULT_CONDITIONS);
    expect(v).toBeGreaterThan(2);
    expect(v).toBeLessThan(target);
    for (let t = 0; t < 120; t += 0.1) v = stepSpeed(v, 300, 0.1, rider, DEFAULT_CONDITIONS);
    expect(v).toBeCloseTo(target, 1);
  });

  it('never goes backwards', () => {
    expect(stepSpeed(1, 0, 1, rider, { ...DEFAULT_CONDITIONS, gradient: 0.15 })).toBe(0);
  });

  it('gets a modest rider up a 20 % cobbled wall, slowly but without stalling', () => {
    const wall = { ...DEFAULT_CONDITIONS, gradient: 0.203, rollingFactor: 2.2 };
    let v = 6;
    for (let t = 0; t < 60; t += 0.05) v = stepSpeed(v, 180, 0.05, rider, wall);
    // 180 W on 20 %: what the power pays for, about 3.5 km/h.
    expect(kmh(v)).toBeGreaterThan(3.4);
    expect(kmh(v)).toBeLessThan(4.2);
    expect(v).toBeCloseTo(steadySpeed(180, rider, wall), 1);
  });

  it('lets whoever keeps pedalling walk up what they cannot ride', () => {
    const wall = { ...DEFAULT_CONDITIONS, gradient: 0.25 };
    let v = 3;
    for (let t = 0; t < 60; t += 0.05) v = stepSpeed(v, 80, 0.05, rider, wall);
    expect(v).toBe(walkingSpeed(80));
    expect(steadySpeed(80, rider, wall)).toBe(walkingSpeed(80));
    // Stop pedalling and the bike stops.
    for (let t = 0; t < 10; t += 0.05) v = stepSpeed(v, 0, 0.05, rider, wall);
    expect(v).toBe(0);
  });

  it('walks faster the harder the rider pushes, with no step at any power', () => {
    expect(walkingSpeed(0)).toBe(0);
    expect(walkingSpeed(10)).toBe(0);
    expect(walkingSpeed(200)).toBe(WALKING_SPEED_MS);
    expect(walkingSpeed(900)).toBe(WALKING_SPEED_MS);
    for (let w = 0; w < 300; w++) {
      const step = walkingSpeed(w + 1) - walkingSpeed(w);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.03);
    }
    // Effort counts on a wall: 150 W walks up quicker than 60 W.
    expect(walkingSpeed(150)).toBeGreaterThan(walkingSpeed(60) + 0.2);
  });

  it('stays stable with the long steps of a tab catching up', () => {
    const wall = { ...DEFAULT_CONDITIONS, gradient: 0.2 };
    let v = 0;
    const seen: number[] = [];
    for (let t = 0; t < 40; t += 0.5) seen.push((v = stepSpeed(v, 300, 0.5, rider, wall)));
    const settled = seen.slice(-10);
    expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(0.2);
  });
});
