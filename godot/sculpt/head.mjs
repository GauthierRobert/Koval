/** Heads: the face both riders share, drawn small and calm; hair as a few big locks. */
import { add, all, ball, both, cone, cut, loft, melt, mix, mul, norm, sub } from './kit.mjs';
import { BONE, only } from './rig.mjs';

/** Skin of a head at `c`: skull, cheeks, chin, nose, ears, and the neck down to `neck`. */
export function face(c, neck, k = 1, { old = false } = {}) {
  const o = (x, y, z) => add(c, [x * k, y * k, z * k]);
  const s = (...r) => r.map((x) => x * k);
  const skull = all(
    0.05 * k,
    ball(o(0, 0.02, 0.005), s(0.086, 0.098, 0.1)),
    ball(o(0, -0.035, -0.03), s(old ? 0.079 : 0.07, 0.066, 0.068)),
    ball(o(0, -0.078, -0.052), s(0.03, 0.022, 0.026)),
    cone(o(0, -0.05, 0.02), neck, (old ? 0.046 : 0.043) * k, (old ? 0.054 : 0.05) * k),
  );
  const cheeks = [1, -1].map((sg) => ball(o(sg * 0.042, -0.032, -0.062), s(0.03, 0.026, 0.026)));
  const ears = [1, -1].map((sg) => ball(o(sg * 0.088, -0.012, 0.012), s(0.012, 0.028, 0.019)));
  const nose = cone(o(0, -0.004, -0.092), o(0, -0.028, -0.108), 0.006 * k, (old ? 0.0135 : 0.0095) * k);
  return {
    f: all(0.018 * k, skull, ...cheeks, nose, ...ears),
    lo: [c[0] - 0.12 * k, neck[1] - 0.05, c[2] - 0.15 * k],
    hi: [c[0] + 0.12 * k, c[1] + 0.13 * k, Math.max(c[2] + 0.12 * k, neck[2] + 0.07)],
    h: 0.0068,
    kind: 0.5,
    bones: (p) => {
      const t = Math.min(Math.max((p[1] - neck[1] + 0.01) / 0.06, 0), 1);
      return [
        [BONE.chest, 1 - t],
        [BONE.head, t],
      ];
    },
  };
}

/** Eyes, brows, a smile: inked on the skin `f`. */
export function features(f, c, k, { ink, brow, lip, old = false }) {
  const shell = (d) => (p) => Math.abs(f(p)) - d;
  const o = (x, y, z) => add(c, [x * k, y * k, z * k]);
  const parts = [];
  const mark = (g, col, d, lo, hi) =>
    parts.push({ f: both(shell(d), g, 0.001), lo, hi, h: 0.0028, col, bones: only(BONE.head), line: false, shade: 0, kind: 0.5, ghost: true });
  for (const sg of [1, -1]) {
    const e = o(sg * 0.036, 0.0, -0.092);
    if (old)
      mark(loft([[add(e, [-0.014 * k, -0.004 * k, 0.004 * k]), 0.02, 0.0028 * k], [add(e, [0, 0.004 * k, 0]), 0.02, 0.0034 * k], [add(e, [0.014 * k, -0.004 * k, 0.004 * k]), 0.02, 0.0028 * k]], null, { right: [0, 0, 1] }), ink, 0.002, add(e, [-0.03, -0.02, -0.03]), add(e, [0.03, 0.02, 0.04]));
    else mark(ball(e, [0.0085 * k, 0.0135 * k, 0.03 * k]), ink, 0.002, add(e, [-0.02, -0.025, -0.03]), add(e, [0.02, 0.025, 0.04]));
    const b = o(sg * 0.038, 0.032, -0.088);
    mark(loft([[add(b, [-sg * 0.015 * k, 0, 0]), 0.02, 0.0036 * k], [add(b, [0, 0.005 * k, 0]), 0.02, 0.0036 * k], [add(b, [sg * 0.017 * k, 0, 0.004]), 0.02, 0.002 * k]], null, { right: [0, 0, 1] }), brow, 0.0024, add(b, [-0.035, -0.02, -0.03]), add(b, [0.035, 0.025, 0.05]));
    const r = o(sg * 0.05, -0.034, -0.078);
    mark(ball(r, [0.014 * k, 0.009 * k, 0.03 * k]), 'd98d74', 0.0012, add(r, [-0.025, -0.02, -0.03]), add(r, [0.025, 0.02, 0.05]));
  }
  const m = o(0, -0.056, -0.09);
  mark(loft([[add(m, [-0.02 * k, 0.005 * k, 0.004]), 0.02, 0.002 * k], [m, 0.02, 0.003 * k], [add(m, [0.02 * k, 0.005 * k, 0.004]), 0.02, 0.002 * k]], null, { right: [0, 0, 1] }), lip, 0.002, add(m, [-0.035, -0.02, -0.03]), add(m, [0.035, 0.025, 0.05]));
  return parts;
}

/** A lock: rooted at `a`, through `b`, to its tip at `c`, `w` wide. */
export const lock = (a, b, c, w, flat = 0.55) =>
  loft([[a, w * 0.75, w * flat * 0.8], [mix(a, b, 0.6), w, w * flat], [mix(b, c, 0.35), w * 0.78, w * flat * 0.8], [c, w * 0.12, w * 0.1]], null, { sub: 5, right: norm([Math.abs(b[2] - a[2]) + 0.4, 0, -(b[0] - a[0])]) });

export { cut, melt, mul, sub };
