import { describe, expect, it } from 'vitest';
import { cloudNoise } from './cloud-noise';

describe('cloudNoise', () => {
  const size = 128;
  const noise = cloudNoise(size);

  it('tiles: the last column and row run into the first without a seam', () => {
    let seam = 0;
    let inside = 0;
    for (let i = 0; i < size; i++) {
      seam += Math.abs(noise[i * size + size - 1] - noise[i * size]);
      seam += Math.abs(noise[(size - 1) * size + i] - noise[i]);
      inside += Math.abs(noise[i * size + 61] - noise[i * size + 60]);
      inside += Math.abs(noise[61 * size + i] - noise[60 * size + i]);
    }
    expect(seam).toBeLessThan(inside * 1.6);
  });

  it('spreads around the middle grey the cloud cover thresholds expect', () => {
    const mean = noise.reduce((a, b) => a + b, 0) / noise.length / 255;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.56);
    expect(Math.max(...noise)).toBeGreaterThan(190);
  });

  it('is computed once per size', () => {
    expect(cloudNoise(size)).toBe(noise);
  });
});
