import { describe, expect, it } from 'vitest';
import { TURN_MIN, TURN_STEPS, daylightAt, mixLight, mixRgba } from './sketch-daylight';
import { LIGHTS } from './sketch-looks';

const min = (m: number) => m * 60;

describe('daylightAt', () => {
  it('keeps the light it started under at first', () => {
    expect(daylightAt('day', 0)).toEqual({ key: 'day', light: LIGHTS.day });
    expect(daylightAt('morning', min(20)).light).toBe(LIGHTS.morning);
  });

  it('never moves an overcast sky or a dusk on', () => {
    expect(daylightAt('overcast', min(600)).light).toBe(LIGHTS.overcast);
    expect(daylightAt('dusk', min(600)).light).toBe(LIGHTS.dusk);
  });

  it('turns the day golden in a few steps, then holds it', () => {
    const keys = new Set<string>();
    for (let m = 69; m <= 69 + TURN_MIN + 2; m += 0.25) keys.add(daylightAt('day', min(m)).key);
    // day, the steps between, golden.
    expect(keys.size).toBe(TURN_STEPS + 1);
    expect(daylightAt('day', min(70 + TURN_MIN + 1)).light).toBe(LIGHTS.golden);
  });

  it('carries a morning all the way to dusk on a very long ride', () => {
    expect(daylightAt('morning', min(35 + 10 + 70 + 10 + 35 + 10 + 1)).light).toBe(LIGHTS.dusk);
  });

  it('names equal lights alike, and different steps apart', () => {
    expect(daylightAt('day', min(72)).key).toBe(daylightAt('day', min(72.1)).key);
    expect(daylightAt('day', min(72)).key).not.toBe(daylightAt('day', min(76)).key);
  });
});

describe('mixLight', () => {
  it('starts and ends on its two lights', () => {
    expect(mixLight(LIGHTS.day, LIGHTS.golden, 0)).toBe(LIGHTS.day);
    expect(mixLight(LIGHTS.day, LIGHTS.golden, 1)).toBe(LIGHTS.golden);
  });

  it('moves the sun and blends every colour on the way', () => {
    const half = mixLight(LIGHTS.day, LIGHTS.golden, 0.5);
    expect(half.sun!.y).toBeCloseTo((LIGHTS.day.sun!.y + LIGHTS.golden.sun!.y) / 2);
    expect(half.tintAmount).toBeCloseTo((LIGHTS.day.tintAmount + LIGHTS.golden.tintAmount) / 2);
    for (const c of [...half.sky, half.sunColor, half.tint, half.cloudTint])
      expect(c).toMatch(/^#[0-9a-f]{6}$/);
    // Day has no paper: golden's fades in from nothing.
    expect(half.paper).toMatch(/^rgba\(255,214,150,0\.11\)$/);
  });

  it('lights the lamps once past halfway to dusk', () => {
    expect(mixLight(LIGHTS.golden, LIGHTS.dusk, 0.3).lamps).toBeFalsy();
    expect(mixLight(LIGHTS.golden, LIGHTS.dusk, 0.7).lamps).toBe(true);
  });
});

describe('mixRgba', () => {
  it('blends colour and transparency', () => {
    expect(mixRgba('rgba(0,0,0,0)', 'rgba(200,100,50,0.5)', 0.5)).toBe('rgba(100,50,25,0.25)');
  });
});
