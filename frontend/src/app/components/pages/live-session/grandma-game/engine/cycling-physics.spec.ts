import { describe, expect, it } from 'vitest';
import { DEFAULT_CONDITIONS, RiderBody, steadySpeed, stepSpeed } from './cycling-physics';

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
});
