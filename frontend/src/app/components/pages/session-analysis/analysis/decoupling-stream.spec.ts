import { describe, expect, it } from 'vitest';
import { cleanHeartRate, cooldownStart, gradeFactor } from './decoupling-stream';

describe('decoupling stream', () => {
  it('rates slopes by their energy cost', () => {
    expect(gradeFactor(0)).toBe(1);
    expect(gradeFactor(0.005)).toBe(1);
    expect(gradeFactor(0.06)).toBeCloseTo(1.27);
    expect(gradeFactor(-0.06)).toBeCloseTo(0.865);
    // Downhill saves less than uphill costs, and nothing more below −10 %.
    expect(1 - gradeFactor(-0.05)).toBeLessThan(gradeFactor(0.05) - 1);
    expect(gradeFactor(-0.3)).toBe(gradeFactor(-0.1));
    expect(gradeFactor(0.5)).toBe(gradeFactor(0.2));
  });

  it('smooths heart-rate spikes and drops impossible values', () => {
    const cleaned = cleanHeartRate([140, 141, 210, 142, 140]);
    expect(cleaned[2]).toBeLessThanOrEqual(142);
    expect(Math.max(...cleaned)).toBeLessThanOrEqual(142);
    expect(cleanHeartRate([0, 25, 250, 150])).toEqual([0, 0, 0, 150]);
  });

  it('finds where the easy tail starts', () => {
    const out = [...Array(3000).fill(200), ...Array(400).fill(80)];
    const start = cooldownStart(out, 0, out.length);
    expect(Math.abs(start - 3000)).toBeLessThanOrEqual(10);
    expect(cooldownStart(Array(3000).fill(200), 0, 3000)).toBe(3000);
    // Never more than 10 minutes.
    const long = [...Array(3000).fill(200), ...Array(1200).fill(80)];
    expect(cooldownStart(long, 0, long.length)).toBe(long.length - 600);
  });
});
