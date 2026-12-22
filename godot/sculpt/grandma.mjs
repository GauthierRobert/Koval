/**
 * Grandma: small, round, and nobody to be trifled with. A flying jacket with its sheepskin collar
 * up, a leather cap, goggles, a white plait and a red scarf in the wind, boots with buckles; bread
 * in front, two rockets, and her cat behind her, in goggles too.
 */
import { add, all, ball, both, clamp, cone, cut, figure, flip, folds, lerp, loft, mix, norm, plate, ribbon, sheet, step, sub, turned, twice } from './kit.mjs';
import { BONE, leg, only, rig, trunk, upper } from './rig.mjs';
import { face, features, lock } from './head.mjs';

const J = rig({
  hip: [0.08, 0.945, 0.255], thigh: 0.385, shin: 0.375,
  waist: [0, 1.05, 0.24], neck: [0, 1.35, 0.15],
  shoulder: [0.158, 1.3, 0.172], elbow: [0.292, 1.145, 0.07], hand: [0.262, 1.1, -0.15],
});
const BODY = upper(J, { soft: 0.05 });
const HEAD = only(BONE.head);
const sides = [1, -1];
const box = (c, r) => ({ lo: sub(c, [r, r, r]), hi: add(c, [r, r, r]) });

/** A wall turned round a centre: `line` its section [radius, height] all the way round. */
const wall = (c, line, wide, deep, n, bump = null) => {
  const at = (t) => {
    const x = clamp(t) * (line.length - 1);
    const i = Math.min(Math.floor(x), line.length - 2);
    return [0, 1].map((k) => lerp(line[i][k], line[i + 1][k], x - i));
  };
  return sheet(n, (line.length - 1) * 2, (u, v) => {
    const a = u * Math.PI * 2;
    let [r, y] = at(v);
    if (bump) [r, y] = bump(a, r, y, v);
    return [c[0] + Math.cos(a) * r * wide, c[1] + y, c[2] + Math.sin(a) * r * deep];
  });
};
/** Wicker: strands over and under, told by colour and a little by relief. */
const wicker = (c, r, tall, wide, deep) => {
  const over = (a, y) => (Math.floor((a / (Math.PI * 2)) * 26) + Math.floor((y / tall) * 8)) % 2 === 0;
  const line = [[0.02, 0], [r * 0.82, 0]];
  for (let i = 0; i <= 8; i++) line.push([r * lerp(0.84, 1, i / 8), (tall * i) / 8]);
  line.push([r * 1.05, tall * 1.0], [r * 1.07, tall * 1.05], [r * 1.0, tall * 1.09], [r * 0.93, tall * 1.02], [r * 0.8, tall * 0.35], [0.02, tall * 0.33]);
  return {
    mesh: wall(c, line, wide, deep, 52, (a, q, y, v) => [q + (y > 0.01 && y < tall * 0.97 && v < 0.7 ? 0.0035 * Math.sin(a * 26) * (Math.floor((y / tall) * 8) % 2 ? 1 : -1) : 0), y]),
    col: (p) => {
      const y = p[1] - c[1];
      const a = Math.atan2((p[2] - c[2]) / deep, (p[0] - c[0]) / wide) + Math.PI;
      if (y > tall * 0.985) return Math.floor(a * 9) % 2 ? 'a8763d' : 'bd8c4d';
      return over(a, y) ? 'cf9f5c' : '9c6d39';
    },
    bones: only(BONE.bike), kind: 0,
  };
};

export function grandma() {
  const parts = [];
  // --- The jacket.
  const jacket = (() => {
    const body = loft([
      [[0, 0.982, 0.25], 0.186, 0.176], [[0, 1.012, 0.248], 0.19, 0.18], [[0, 1.05, 0.244], 0.202, 0.19], [[0, 1.1, 0.24], 0.204, 0.192],
      [[0, 1.165, 0.232], 0.2, 0.185], [[0, 1.24, 0.216], 0.192, 0.168], [[0, 1.3, 0.196], 0.17, 0.14], [[0, 1.34, 0.172], 0.12, 0.104], [[0, 1.364, 0.152], 0.08, 0.078],
    ], (u, a) => 0.003 * Math.sin(a * 9) * step(0.4, 1.4, u) * step(3.2, 1.8, u), { flat: true });
    const sleeve = (sg) => {
      const [s, e, h] = [J.shoulder, J.elbow, J.hand].map((p) => flip(p, sg));
      return loft([
        [add(s, [-sg * 0.04, 0.0, 0.005]), 0.066, 0.07], [mix(s, e, 0.2), 0.079, 0.081], [mix(s, e, 0.6), 0.073, 0.075],
        [add(e, [0, -0.004, 0.006]), 0.064, 0.066], [mix(e, h, 0.4), 0.06, 0.062], [mix(e, h, 0.66), 0.053, 0.055], [mix(e, h, 0.74), 0.04, 0.041],
      ], (u, a) => 0.004 * Math.sin(u * 6 + a * 2) * step(0.8, 1.6, u), { flat: true });
    };
    return folds(all(0.045, body, sleeve(1), sleeve(-1), ball([0, 1.2, 0.32], [0.13, 0.11, 0.07])), [
      ...twice([
        [[0.15, 1.3, 0.24], [0.05, 1.1, 0.41], 0.015, 0.01],
        [[0.17, 1.24, 0.24], [0.09, 1.07, 0.39], 0.013, 0.01],
        [[0.12, 1.21, 0.37], [0.09, 1.08, 0.4], 0.012, -0.01],
        [[0.03, 1.2, 0.4], [0.02, 1.07, 0.41], 0.012, -0.008],
        [[0.185, 1.26, 0.17], [0.17, 1.12, 0.17], 0.014, -0.013],
        [[0.22, 1.12, 0.14], [0.3, 1.1, 0.06], 0.011, 0.01],
        [[0.2, 1.17, 0.16], [0.3, 1.15, 0.11], 0.011, 0.009],
        [[0.22, 1.09, 0.07], [0.31, 1.08, 0.01], 0.011, 0.008],
        [[0.17, 1.24, 0.24], [0.25, 1.2, 0.15], 0.012, 0.008],
      ]),
    ]);
  })();
  const LEATHER = '4a332b';
  const DARK = '2b2120';
  const BRASS = 'c9983f';
  // On her back, her arms: the emblem she flies under (a paw), and two bands for as many wars.
  const disc = (y, r) => (p) => (p[2] > 0.26 ? Math.hypot(p[0], p[1] - y) - r : 1);
  const oval = (x, y, rx, ry) => (p) => (p[2] > 0.26 ? (Math.hypot((p[0] - x) / rx, (p[1] - y) / ry) - 1) * Math.min(rx, ry) : 1);
  const band = (from, to) => (p) => {
    const sg = p[0] < 0 ? -1 : 1;
    const [a, b] = [flip(J.shoulder, sg), flip(J.elbow, sg)];
    const v = sub(b, a);
    const l = Math.hypot(...v);
    const t = [0, 1, 2].reduce((d, k) => d + ((p[k] - a[k]) * v[k]) / l, 0);
    return Math.abs(p[0]) > 0.19 ? Math.max(from - t, t - to) : 1;
  };
  const Y = 1.178;
  parts.push({ f: jacket, lo: [-0.42, 0.96, -0.14], hi: [0.42, 1.4, 0.47], h: 0.0098, col: LEATHER, bones: BODY, panels: [
    [disc(Y, 0.088), BRASS], [disc(Y, 0.079), 'efe3c8'],
    [oval(0, Y - 0.02, 0.034, 0.028), 'b83a2c'],
    ...[[-0.04, 0.006], [-0.015, 0.034], [0.015, 0.034], [0.04, 0.006]].map(([x, y]) => [oval(x, Y + y, 0.0125, 0.0165), 'b83a2c']),
    [band(0.098, 0.112), 'efe3c8'], [band(0.122, 0.136), 'efe3c8'],
  ] });
  for (const sg of sides) {
    const [e, h] = [flip(J.elbow, sg), flip(J.hand, sg)];
    parts.push({ f: loft([[mix(e, h, 0.69), 0.045, 0.046], [mix(e, h, 0.77), 0.045, 0.046], [mix(e, h, 0.85), 0.038, 0.038]], (u, a) => 0.0022 * Math.sin(a * 14), { flat: true }), ...box(mix(e, h, 0.77), 0.065), h: 0.0066, col: DARK, bones: BODY });
    const palm = add(h, [0, 0.018, 0.006]);
    const fingers = [0, 1, 2, 3].map((i) => {
      const a = add(h, [sg * 0.004, 0.024, -0.03 + i * 0.017]);
      return all(0.005, cone(a, add(a, [sg * 0.024, -0.014, 0]), 0.0108, 0.0104), cone(add(a, [sg * 0.024, -0.014, 0]), add(a, [sg * 0.014, -0.036, 0]), 0.0104, 0.009));
    });
    // Gloves without fingers.
    parts.push({ f: all(0.014, loft([[mix(e, h, 0.72), 0.03, 0.03], [mix(e, palm, 0.93), 0.024, 0.021]]), ball(palm, [0.025, 0.021, 0.042]), cone(palm, add(h, [-sg * 0.026, -0.008, -0.03]), 0.0125, 0.0095), all(0.004, ...fingers)), ...box(add(h, [0, 0, 0.02]), 0.1), h: 0.0064, col: '7a4a2c', kind: 0, bones: BODY, panels: [[(p) => 0.027 - sg * (p[0] - h[0]), 'e6b797']] });
  }
  // The waistband, and the sheepskin of the collar, up.
  parts.push({ f: both((p) => Math.abs(jacket(p) - 0.002) - 0.008 - 0.0016 * Math.sin(Math.atan2(p[2] - 0.248, p[0]) * 46), (p) => Math.abs(p[1] - 1.0) - 0.021, 0.006), lo: [-0.24, 0.96, 0.0], hi: [0.24, 1.04, 0.47], h: 0.0078, col: DARK, bones: trunk(J) });
  const wool = [];
  for (let i = 0; i < 21; i++) {
    const a = -Math.PI * 0.30 + (i / 20) * Math.PI * 1.6;
    const back = Math.max(Math.sin(a), 0);
    for (const [r, y, w] of [[0.128, 1.322, 0.036], [0.122, 1.352 + 0.022 * back, 0.036]])
      wool.push(ball([Math.cos(a) * r * 1.06, y + 0.004 * Math.sin(i * 2.7), 0.166 + Math.sin(a) * r], [w, w * (1 + 0.12 * Math.sin(i * 1.9)), w]));
  }
  const fleece = all(0.016, ...wool);
  parts.push({ f: (p) => fleece(p) - 0.0035 * Math.sin(p[0] * 150) * Math.sin(p[1] * 160 + 1) * Math.sin(p[2] * 150), lo: [-0.2, 1.26, 0.0], hi: [0.2, 1.44, 0.35], h: 0.0082, col: (p) => (Math.sin(p[0] * 90 + 1) * Math.sin(p[1] * 110) * Math.sin(p[2] * 95) > 0.25 ? 'd9c8a4' : 'efe3c8'), bones: BODY });
  // --- Breeches, a belt, boots to the calf with their buckles.
  const LEG = leg(J);
  const breeches = (sg) => {
    const [k, a, h] = [flip(J.knee, sg), flip(J.ankle, sg), flip(J.hip, sg)];
    return loft([[add(h, [sg * 0.012, 0.0, 0.0]), 0.112, 0.116], [mix(h, k, 0.35), 0.108, 0.112], [mix(h, k, 0.75), 0.085, 0.088], [k, 0.068, 0.07], [mix(k, a, 0.3), 0.056, 0.06], [mix(k, a, 0.5), 0.046, 0.05]], (u, an) => 0.004 * Math.sin(u * 7 + an * 2) * step(1.2, 2.4, u));
  };
  const seat = all(0.05, ball([0, 0.955, 0.262], [0.186, 0.105, 0.172]), breeches(1), breeches(-1));
  parts.push({ f: folds(seat, twice([
    [[0.05, 0.9, 0.39], [0.17, 0.86, 0.2], 0.013, -0.009], [[0.18, 0.95, 0.15], [0.16, 0.84, 0.08], 0.012, -0.008], [[0.1, 1.0, 0.41], [0.15, 0.9, 0.36], 0.012, 0.007],
  ])), lo: [-0.3, 0.42, -0.24], hi: [0.3, 1.06, 0.46], h: 0.0102, col: '5b6750', bones: LEG });
  for (const sg of sides) {
    const [k, a] = [flip(J.knee, sg), flip(J.ankle, sg)];
    const FOOT = only(BONE.foot[sg > 0 ? 1 : 0]);
    parts.push({ f: loft([[mix(k, a, 0.42), 0.057, 0.061], [mix(k, a, 0.6), 0.05, 0.055], [mix(k, a, 0.85), 0.043, 0.049], [add(a, [0, -0.01, 0.004]), 0.044, 0.052]], (u, an) => 0.003 * Math.sin(u * 9 + an) * step(1, 2, u), { flat: true }), ...box(mix(k, a, 0.7), 0.17), h: 0.0084, col: '3a2a24', bones: LEG });
    parts.push({ f: loft([[mix(k, a, 0.38), 0.062, 0.066], [mix(k, a, 0.47), 0.063, 0.067]], null, { flat: true }), ...box(mix(k, a, 0.43), 0.1), h: 0.0078, col: '6f4a34', bones: LEG });
    const boot = all(0.03, loft([[add(a, [0, 0.03, 0.006]), 0.042, 0.046], [add(a, [0, -0.035, 0.012]), 0.043, 0.052]], null, { flat: true }), ball(add(a, [0, -0.045, 0.026]), [0.04, 0.034, 0.046]), loft([[add(a, [0, -0.04, -0.01]), 0.04, 0.038], [add(a, [0, -0.052, -0.08]), 0.047, 0.032], [add(a, [0, -0.056, -0.13]), 0.037, 0.025]]));
    const sole = both((p) => boot(p) - 0.006, (p) => p[1] - (a[1] - 0.066), 0.006);
    parts.push({ f: turned(boot, a, 0, -0.14), ...box(add(a, [0, -0.04, -0.04]), 0.16), h: 0.0076, col: '3a2a24', bones: FOOT });
    parts.push({ f: turned(sole, a, 0, -0.14), ...box(add(a, [0, -0.06, -0.04]), 0.16), h: 0.0076, col: '191514', bones: FOOT });
    for (const [t, w] of [[0.62, 0.053], [0.8, 0.049]]) {
      const c = mix(k, a, t);
      parts.push({ f: loft([[mix(k, a, t - 0.022), w, w + 0.005], [mix(k, a, t + 0.022), w, w + 0.005]], null, { flat: true }), ...box(c, 0.085), h: 0.0066, col: '6f4a34', bones: LEG });
      parts.push({ f: plate(add(c, [sg * w, 0, 0]), [0.006, 0.0125, 0.0125], 0.003), ...box(add(c, [sg * w, 0, 0]), 0.024), h: 0.0056, col: BRASS, bones: LEG, shade: 0.3 });
    }
  }
  // --- The scarf: wound twice, two long tails.
  const wound = (y, r, z, tilt) => sheet(30, 10, (u, v) => {
    const a = u * Math.PI * 2;
    const b = v * Math.PI * 2;
    const w = 0.026 + 0.0045 * Math.sin(a * 5 + y * 40);
    return [Math.cos(a) * (r + Math.cos(b) * w), y + Math.sin(b) * w * 0.95 + Math.sin(a) * tilt, z + Math.sin(a) * (r * 0.98 + Math.cos(b) * w)];
  }, { out: -1 });
  const red = 'c2493a';
  parts.push({ mesh: wound(1.348, 0.084, 0.158, 0.006), col: red, bones: trunk(J) });
  parts.push({ mesh: wound(1.378, 0.072, 0.148, -0.01), col: 'cc5341', bones: trunk(J) });
  for (const [x, long, seed] of [[0.045, 0.78, 0], [0.015, 0.58, 2]]) {
    const at = (t) => [x + 0.05 * Math.sin(t * 3 + seed), 1.385 + 0.035 * Math.sin(t * 4.2 + seed) - 0.02 * t, 0.25 + long * t];
    const mesh = ribbon(at, (t) => lerp(0.02, 0.056, step(0, 0.35, t)), 0.0062, (t) => [0.35 * Math.sin(t * 2.5 + seed), 1, 0], 44);
    parts.push({ mesh, col: (p, n, [, t]) => { return (t > 0.8 && t < 0.86) || (t > 0.9 && t < 0.955) ? 'f2dfba' : red; }, bones: trunk(J), loose: (p) => clamp((p[2] - 0.26) / 0.6) });
  }
  // --- Head, white hair in a plait, leather cap, goggles.
  const c = [0, 1.488, 0.092];
  const K = 1.17;
  const o = (x, y, z) => add(c, [x * K, y * K, z * K]);
  const skinOf = face(c, [0, 1.345, 0.15], K, { old: true });
  parts.push({ ...skinOf, col: 'e9bd9f' });
  parts.push(...features(skinOf.f, c, K, { ink: '3a2a2a', brow: 'cfc8c2', lip: 'a5574a', old: true }));
  // What the cap lets out: locks over the brow and the ears, and a plait as long as her arm.
  const swept = sides.flatMap((s) => [
    lock(o(s * 0.03, 0.082, -0.078), o(s * 0.07, 0.055, -0.098), o(s * 0.105, 0.03, -0.06), 0.02 * K),
    lock(o(s * 0.092, -0.02, -0.035), o(s * 0.104, -0.06, -0.015), o(s * 0.115, -0.09, 0.03), 0.017 * K),
    lock(o(s * 0.06, -0.075, 0.065), o(s * 0.05, -0.085, 0.1), o(s * 0.02, -0.075, 0.125), 0.024 * K),
  ]);
  const HAIR = 'ece7df';
  parts.push({ f: all(0.006, ...swept), ...box(o(0, 0, 0.02), 0.17), h: 0.0066, col: HAIR, kind: 1, bones: HEAD });
  const root = o(-0.02, -0.07, 0.105);
  const along = (t) => add(root, [-0.07 * t + 0.02 * Math.sin(t * 5), 0.03 * Math.sin(t * 3.4) - 0.10 * t, 0.43 * t]);
  const plait = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10.5;
    const w = 0.031 * (1 - 0.45 * t);
    const c = along(t);
    for (const g of [1, -1]) plait.push(turned(ball(add(c, [g * w * 0.42, 0, 0]), [w * 0.72, w * 0.8, w * 1.12]), c, 1, g * 0.55));
  }
  const loosen = (p) => 0.9 * clamp((p[2] - root[2] - 0.03) / 0.42);
  parts.push({ f: all(0.004, ...plait), lo: add(root, [-0.16, -0.18, -0.05]), hi: add(root, [0.07, 0.1, 0.46]), h: 0.0066, col: HAIR, kind: 1, bones: HEAD, loose: loosen });
  parts.push({ f: cone(along(0.97), along(1.03), 0.019, 0.018), ...box(along(1), 0.04), h: 0.0066, col: red, bones: HEAD, loose: loosen });
  parts.push({ f: cone(along(1.04), along(1.2), 0.017, 0.003), ...box(along(1.12), 0.07), h: 0.0066, col: HAIR, kind: 1, bones: HEAD, loose: loosen });
  // The cap: cut away round the face, flaps over the ears, seams.
  const shell = cut(all(0.02, ball(o(0, 0.03, 0.012), [0.108 * K, 0.108 * K, 0.111 * K]), ...sides.map((s) => ball(o(s * 0.086, -0.035, 0.012), [0.023 * K, 0.05 * K, 0.042 * K]))), all(0.03, ball(o(0, -0.03, -0.13), [0.085 * K, 0.098 * K, 0.1 * K]), ball(o(0, -0.16, -0.03), [0.12 * K, 0.075 * K, 0.12 * K])), 0.012);
  const seam = (x) => (p) => (p[1] > c[1] + 0.02 ? Math.abs(p[0] - x) - 0.0035 : 1);
  parts.push({ f: shell, ...box(o(0, 0.02, 0.01), 0.165), h: 0.0072, col: '7d4c2c', bones: HEAD, panels: [[seam(0.032 * K), '5a3520'], [seam(-0.032 * K), '5a3520']] });
  for (const s of sides) {
    const q = o(s * 0.098, -0.075, 0.012);
    parts.push({ mesh: ribbon((t) => add(q, [s * 0.012 * t, -0.075 * t, 0.045 * t]), () => 0.009, 0.0035, [1, 0, 0], 8), col: '5a3520', bones: HEAD, loose: (p) => clamp((q[1] - p[1]) / 0.12) });
  }
  // Goggles: brass, green glass, a strap over the cap.
  const S = o(0, 0.012, 0.004);
  parts.push({ mesh: sheet(40, 4, (u, v) => {
    const a = u * Math.PI * 2;
    const h = (v - 0.5) * 0.028;
    const lift = 0.018 * Math.max(Math.sin(a), 0);
    return [S[0] + Math.cos(a) * 0.1125 * K, S[1] + h + lift, S[2] + Math.sin(a) * 0.1155 * K];
  }), col: DARK, bones: HEAD });
  for (const s of sides) {
    const e = o(s * 0.039, 0.002, -0.106);
    const round = (r0, y, z0, bulge) => sheet(22, 7, (u, v) => {
      const a = u * Math.PI * 2;
      const b = v * Math.PI * 2;
      const r = r0 + Math.cos(b) * y;
      return [e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r * 0.92, e[2] + z0 + Math.sin(b) * bulge + Math.abs(Math.cos(a)) * 0.010];
    });
    parts.push({ mesh: round(0.034 * K, 0.0068, 0, 0.010), col: BRASS, bones: HEAD, shade: 0.4 });
    parts.push({ mesh: sheet(20, 5, (u, v) => {
      const a = u * Math.PI * 2;
      const r = 0.033 * K * v;
      return [e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r * 0.92, e[2] - 0.004 - 0.008 * (1 - v * v) + Math.abs(Math.cos(a)) * 0.010 * v];
    }), col: (p) => { const d = (p[0] - e[0]) * 0.8 + (p[1] - e[1]); return d > 0.004 && d < 0.018 ? 'd8efe2' : '4f8f86'; }, bones: HEAD, line: false, shade: 0 });
  }
  parts.push({ f: cone(o(-0.012, 0.004, -0.112), o(0.012, 0.004, -0.112), 0.006, 0.006), ...box(o(0, 0.004, -0.112), 0.03), h: 0.0056, col: BRASS, bones: HEAD });
  const H = o(0, 0.066, 0.012);
  parts.push(...bread());
  const pet = cat();
  parts.push(...pet);
  // Where the spots of her jacket go: on its skin, in rows.
  const spots = [];
  for (let row = 0; row < 6; row++)
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5 * (row % 2)) / 12) * Math.PI * 2;
      let p = [Math.cos(a) * 0.3, 1.095 + row * 0.041, 0.225 + Math.sin(a) * 0.3];
      const d = norm([-Math.cos(a), 0, -Math.sin(a)]);
      for (let s = 0; s < 40; s++) p = add(p, d.map((x) => x * jacket(p) * 0.6));
      if (Math.abs(p[0]) < 0.17) spots.push(p.map((x) => Math.round(x * 1e4) / 1e4));
    }
  return figure(parts, { more: { joints: J, spots, hat: H } });
}

function bread() {
  const c = [0, 0.965, -0.62];
  const out = [wicker(c, 0.2, 0.19, 1, 0.78)];
  const bike = only(BONE.bike);
  [[-0.11, -0.2, 'd9983f'], [-0.055, -0.08, 'cf8b36'], [-0.005, 0.05, 'e0a44c']].forEach(([x, lean, col], i) => {
    const a = add(c, [x + 0.01, 0.06, 0.02 - i * 0.02]);
    const b = add(a, [lean * 0.4, 0.38 + 0.03 * i, 0.05 - i * 0.02]);
    const f = loft([[a, 0.024, 0.024], [mix(a, b, 0.3), 0.035, 0.033], [mix(a, b, 0.75), 0.034, 0.032], [b, 0.012, 0.012]]);
    out.push({ f: (p) => f(p) + 0.0045 * step(0.6, 1, Math.sin((p[1] * 2 + p[0]) * 62)) * step(0.0, 0.02, p[2] - c[2] + 0.02), ...box(mix(a, b, 0.5), 0.26), h: 0.0098, col: (p) => (Math.sin((p[1] * 2 + p[0]) * 62) > 0.72 ? 'f2d49a' : col), bones: bike });
  });
  // A bunch from the garden: leaves, then heads of flowers looking every way.
  const g = add(c, [0.095, 0.2, 0.0]);
  out.push({ f: all(0.02, ball(g, [0.085, 0.06, 0.1]), ball(add(g, [0.03, 0.05, 0.04]), [0.05, 0.04, 0.05]), ball(add(g, [-0.03, 0.05, -0.05]), [0.05, 0.045, 0.05])), ...box(g, 0.16), h: 0.0105, col: '5f8f45', bones: bike });
  const cols = ['e4573d', 'f7f0dc', 'f2b63c', 'd96f9a'];
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996;
    const y = 1 - (i + 0.5) / 15;
    const r = Math.sqrt(1 - y * y);
    const n = norm([Math.cos(a) * r, y + 0.25, Math.sin(a) * r]);
    const at = add(g, [n[0] * 0.105, n[1] * 0.115 + 0.015, n[2] * 0.115]);
    const x = norm([n[1], -n[0], 0.01]);
    const z = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]];
    const big = 0.03 + 0.007 * (i % 3);
    out.push({ mesh: sheet(20, 6, (u, v) => {
      const t = u * Math.PI * 2;
      const q = v < 0.5 ? v * 2 : 2 - v * 2;
      const rr = big * q * (0.78 + 0.22 * Math.cos(t * 5));
      const up = (v < 0.5 ? 0.012 : 0.004) * (1 - q) + 0.012 * q * q;
      return add(at, [0, 1, 2].map((k) => x[k] * Math.cos(t) * rr + z[k] * Math.sin(t) * rr + n[k] * up));
    }), col: cols[i % 4], bones: bike, line: false, shade: 0.5 });
    out.push({ f: ball(add(at, n.map((q) => q * 0.012)), [0.0105, 0.0105, 0.0105]), ...box(add(at, n.map((q) => q * 0.012)), 0.016), h: 0.0062, col: i % 4 === 2 ? '8a4a24' : 'f0b440', bones: bike, line: false, shade: 0 });
  }
  return out;
}

/** The cat, in a basket behind her, watching the road (and you). */
function cat() {
  const c = [0, 0.755, 0.615];
  const out = [wicker(c, 0.165, 0.15, 1, 1.05)];
  const o = (x, y, z) => add(c, [x, y, z]);
  const h = o(0.012, 0.268, 0.062);
  const PET = (p) => {
    const t = step(h[1] - 0.075, h[1] - 0.035, p[1]);
    return [[BONE.bike, 1 - t], [BONE.pet, t]];
  };
  const body = all(0.04, ball(o(0, 0.13, 0.0), [0.098, 0.09, 0.105]), ball(o(0.006, 0.17, 0.045), [0.068, 0.075, 0.062]), cone(o(0.008, 0.2, 0.05), h, 0.05, 0.045));
  const ear = (s) => cone(add(h, [s * 0.036, 0.034, -0.006]), add(h, [s * 0.049, 0.082, -0.01]), 0.023, 0.003);
  const head = all(0.016, ball(h, [0.066, 0.055, 0.056]), ball(add(h, [0, -0.016, 0.028]), [0.036, 0.027, 0.034]), ear(1), ear(-1));
  const paws = [1, -1].map((s) => all(0.012, ball(o(s * 0.045, 0.158, 0.162), [0.021, 0.018, 0.024]), cone(o(s * 0.042, 0.15, 0.09), o(s * 0.045, 0.158, 0.155), 0.021, 0.018)));
  const fur = (p) => {
    const q = sub(p, h);
    if (q[2] > 0.022 && q[1] < 0.002 + 0.02 * Math.abs(q[0]) / 0.05 && Math.abs(q[0]) < 0.042) return 'fbf3e4';
    if (p[1] < h[1] - 0.04 && p[2] > c[2] + 0.075 && Math.abs(p[0] - 0.006) < 0.045) return 'fbf3e4';
    if (q[1] > 0.02 && Math.abs(q[0]) < 0.03 && Math.sin(q[0] * 330) > 0.35) return 'bf6a2a';
    if (p[1] < h[1] - 0.03 && Math.sin(p[1] * 175 + Math.abs(p[0]) * 40) > 0.45) return 'bf6a2a';
    return 'e59a4c';
  };
  const f = all(0.014, body, head, ...paws);
  out.push({ f, ...box(o(0, 0.2, 0.03), 0.2), lo: o(-0.14, 0.05, -0.13), hi: o(0.14, 0.37, 0.21), h: 0.0068, col: fur, kind: 1, bones: PET });
  const tail = loft([[o(0.07, 0.13, -0.05), 0.022, 0.022], [o(0.14, 0.18, -0.03), 0.023, 0.023], [o(0.195, 0.14, 0.01), 0.023, 0.023], [o(0.215, 0.04, 0.03), 0.023, 0.023], [o(0.22, -0.06, 0.05), 0.022, 0.022], [o(0.2, -0.11, 0.075), 0.012, 0.012]]);
  out.push({ f: tail, lo: o(0.03, -0.15, -0.1), hi: o(0.27, 0.23, 0.12), h: 0.0078, col: (p) => (tail.u(p) > 4.3 ? 'fbf3e4' : Math.sin(tail.u(p) * 7) > 0.35 ? 'bf6a2a' : 'e59a4c'), kind: 1, bones: only(BONE.bike), loose: (p) => 0.55 * clamp((c[1] + 0.13 - p[1]) / 0.24) });
  const mark = (g, col, at, r = 0.022) => out.push({ f: both((p) => Math.abs(f(p)) - 0.002, g, 0.001), ...box(at, r), h: 0.0028, col, bones: only(BONE.pet), line: false, shade: 0, ghost: true });
  for (const s of sides) {
    const e = add(h, [s * 0.028, 0.006, 0.05]);
    mark(ball(e, [0.0085, 0.0105, 0.03]), '2c2a22', e);
    mark(ball(add(h, [s * 0.041, 0.052, 0.014]), [0.009, 0.017, 0.02]), 'eab09a', add(h, [s * 0.041, 0.052, 0.014]), 0.03);
  }
  for (const s of sides) {
    const e = add(h, [s * 0.028, 0.008, 0.056]);
    out.push({ mesh: sheet(16, 5, (u, v) => { const a = u * Math.PI * 2; const b = v * Math.PI * 2; const r = 0.0175 + Math.cos(b) * 0.0036; return [e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r, e[2] + Math.sin(b) * 0.005 - Math.abs(Math.cos(a)) * 0.006]; }), col: 'c9983f', bones: only(BONE.pet), line: false, shade: 0 });
  }
  out.push({ mesh: sheet(26, 3, (u, v) => { const a = u * Math.PI * 2; return [h[0] + Math.cos(a) * 0.069, h[1] + 0.008 + (v - 0.5) * 0.014, h[2] + Math.sin(a) * 0.0595]; }), col: '2b2120', bones: only(BONE.pet), line: false });
  mark(ball(add(h, [0, -0.006, 0.062]), [0.007, 0.005, 0.02]), 'c2645a', add(h, [0, -0.006, 0.062]));
  return out;
}
