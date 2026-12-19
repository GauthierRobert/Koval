import { describe, expect, it } from 'vitest';
import { LIGHTS } from './sketch-looks';
import { shadowFor } from './sketch-rider-art';

describe('shadowFor', () => {
  it('falls away from the sun', () => {
    // Morning: the sun on the left of the road, the shadow to the right; the others, left.
    expect(shadowFor(LIGHTS.morning).x).toBeGreaterThan(0);
    expect(shadowFor(LIGHTS.day).x).toBeLessThan(0);
    expect(shadowFor(LIGHTS.dusk).x).toBeLessThan(0);
  });

  it('is longer and reaches nearer the camera when the sun is low', () => {
    expect(shadowFor(LIGHTS.dusk).rx).toBeGreaterThan(shadowFor(LIGHTS.day).rx);
    expect(shadowFor(LIGHTS.dusk).y).toBeGreaterThan(shadowFor(LIGHTS.day).y);
  });

  it('is only a soft pool under a grey sky', () => {
    expect(shadowFor(LIGHTS.overcast)).toMatchObject({ hard: false, x: 0 });
  });

  it('stays inside the baked rider (see sketch-riders BOX: -48 to 62, down to 14)', () => {
    for (const light of Object.values(LIGHTS)) {
      const s = shadowFor(light);
      const reach = s.rx * Math.cos(s.turn) + s.ry * Math.abs(Math.sin(s.turn));
      expect(s.x - reach).toBeGreaterThanOrEqual(-48);
      expect(s.x + reach).toBeLessThanOrEqual(62);
      expect(s.y + Math.hypot(s.ry, Math.sin(s.turn) * s.rx)).toBeLessThanOrEqual(14);
    }
  });
});
