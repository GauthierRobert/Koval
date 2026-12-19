import { describe, expect, it } from 'vitest';
import { LIGHTS } from './sketch-looks';
import { bakeColour, seasonColour, seasonOf } from './sketch-seasons';

const hue = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
};

describe('seasonOf', () => {
  it('follows the calendar of the northern half of the world', () => {
    expect(seasonOf(new Date(2026, 3, 10))).toBe('spring');
    expect(seasonOf(new Date(2026, 6, 10))).toBe('summer');
    expect(seasonOf(new Date(2026, 9, 10))).toBe('autumn');
    expect(seasonOf(new Date(2026, 11, 19))).toBe('summer');
  });
});

describe('seasonColour', () => {
  const meadow = '#7fae5a';

  it('leaves summer, and colours that are not green, as they are', () => {
    expect(seasonColour(meadow, 'summer')).toBe(meadow);
    expect(seasonColour('#d8452f', 'autumn')).toBe('#d8452f');
    expect(seasonColour('#e6e1d8', 'spring')).toBe('#e6e1d8');
    expect(seasonColour('rgba(1,2,3,0.5)', 'autumn')).toBe('rgba(1,2,3,0.5)');
  });

  it('turns greens warmer in autumn, some more than others', () => {
    const turned = [0, 1, 2].map((salt) => hue(seasonColour(meadow, 'autumn', salt)));
    for (const h of turned) expect(h).toBeLessThan(hue(meadow));
    expect(new Set(turned.map(Math.round)).size).toBe(3);
  });

  it('makes spring greens fresher (yellower)', () => {
    expect(hue(seasonColour('#4f8a55', 'spring'))).toBeLessThan(hue('#4f8a55'));
  });
});

describe('bakeColour', () => {
  it('lights the windows of houses at dusk, not by day', () => {
    expect(bakeColour('house', LIGHTS.day, 'summer')).toBeNull();
    const dusk = bakeColour('house', LIGHTS.dusk, 'summer')!;
    expect(dusk('#9cc4d8')).not.toBe('#9cc4d8');
    expect(dusk('#d2b47e')).toBe('#d2b47e');
  });

  it('turns the trees in autumn but not the cows', () => {
    expect(bakeColour('cow', LIGHTS.day, 'autumn')).toBeNull();
    const oak = bakeColour('oak', LIGHTS.day, 'autumn')!;
    expect(hue(oak('#6f9a4a'))).toBeLessThan(hue('#6f9a4a') - 30);
  });
});
