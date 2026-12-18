import { describe, expect, it } from 'vitest';
import { LOOKS } from './sketch-looks';
import { Landmark, paintLandmarks } from './sketch-landmarks';
import type { Ctx } from './sketch-ink';

/**
 * A 2D context that only remembers where it was asked to draw, through `translate`/`rotate`:
 * enough to check that a landmark stays inside the panorama.
 */
function recorder(): { ctx: Ctx; points: { x: number; y: number }[] } {
  const points: { x: number; y: number }[] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const at = (x: number, y: number) =>
    points.push({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  const calls: Record<string, (...a: number[]) => void> = {
    moveTo: at,
    lineTo: at,
    quadraticCurveTo: (_cx, _cy, x, y) => at(x, y),
    bezierCurveTo: (_a, _b, _c, _d, x, y) => at(x, y),
    arc: (x, y, r) => (at(x, y - r), at(x, y + r)),
    ellipse: (x, y, _rx, ry) => (at(x, y - ry), at(x, y + ry)),
    save: () => stack.push(m),
    restore: () => (m = stack.pop() ?? m),
    translate: (x, y) =>
      (m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]),
    rotate: (a) => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      m = [
        m[0] * c + m[2] * s,
        m[1] * c + m[3] * s,
        m[2] * c - m[0] * s,
        m[3] * c - m[1] * s,
        m[4],
        m[5],
      ];
    },
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, key: string) => calls[key] ?? (() => undefined),
    set: () => true,
  }) as unknown as Ctx;
  return { ctx, points };
}

describe('landmarks', () => {
  it('gives every region a landmark of its own', () => {
    const marks = Object.values(LOOKS).map((l) => l.landmark);
    expect(marks.every(Boolean)).toBe(true);
    expect(new Set(marks).size).toBe(marks.length);
  });

  it('keeps every landmark inside the panorama, whatever stands in front of it', () => {
    const width = 2400;
    const height = 160;
    for (const [region, look] of Object.entries(LOOKS)) {
      // The range in front as high as it ever stands, and as low.
      for (const crest of [0.3, 0.85]) {
        const { ctx, points } = recorder();
        // `Path2D` does not exist under Node: the arch's opening is drawn with it.
        if (look.landmark === ('arch' as Landmark) && typeof Path2D === 'undefined') continue;
        paintLandmarks(ctx, look, width, height, () => height * crest);
        expect(points.length, region).toBeGreaterThan(0);
        const top = Math.min(...points.map((p) => p.y));
        const left = Math.min(...points.map((p) => p.x));
        const right = Math.max(...points.map((p) => p.x));
        expect(top, `${region} at ${crest}`).toBeGreaterThanOrEqual(-0.5);
        expect(left, region).toBeGreaterThanOrEqual(0);
        expect(right, region).toBeLessThanOrEqual(width);
      }
    }
  });
});
