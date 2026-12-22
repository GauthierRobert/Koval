import { describe, expect, it } from 'vitest';
import { cloudShadeAt } from './sketch-fields';

describe('cloudShadeAt', () => {
  const along = (time: number) => Array.from({ length: 2000 }, (_, i) => cloudShadeAt(i * 5, time));

  it('comes in a few whole tones between sunlit and full shade', () => {
    for (const v of along(0)) expect([0, 1 / 3, 2 / 3, 1]).toContainEqual(v);
  });

  it('leaves most of the land in the sun, with some shadows over it', () => {
    const shade = along(0);
    const sunlit = shade.filter((v) => v === 0).length / shade.length;
    expect(sunlit).toBeGreaterThan(0.5);
    expect(sunlit).toBeLessThan(0.95);
  });

  it('moves the shadows with the wind', () => {
    expect(along(30)).not.toEqual(along(0));
  });
});
