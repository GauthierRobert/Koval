/**
 * Grandma: small, round and upright under a great straw hat; a mustard cardigan drawn in by the
 * bow of her apron, a full blue skirt, a red scarf in the wind. Her cat rides behind her.
 */
import { add, all, ball, both, clamp, cone, cut, figure, flip, folds, lerp, loft, mix, norm, plate, ribbon, sheet, step, sub, turned, twice } from './kit.mjs';
import { BONE, leg, only, rig, skirt, trunk, upper } from './rig.mjs';
import { face, features, lock } from './head.mjs';

const J = rig({
  hip: [0.08, 0.945, 0.255], thigh: 0.385, shin: 0.375,
  waist: [0, 1.05, 0.24], neck: [0, 1.35, 0.15],
  shoulder: [0.15, 1.3, 0.172], elbow: [0.262, 1.125, 0.075], hand: [0.262, 1.1, -0.15],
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
  // --- The cardigan.
  const cardigan = (() => {
    const body = loft([
      [[0, 0.945, 0.252], 0.212, 0.196], [[0, 0.99, 0.25], 0.196, 0.182], [[0, 1.04, 0.244], 0.176, 0.166], [[0, 1.085, 0.24], 0.182, 0.172],
      [[0, 1.16, 0.232], 0.19, 0.175], [[0, 1.235, 0.216], 0.18, 0.158], [[0, 1.295, 0.196], 0.158, 0.13], [[0, 1.335, 0.172], 0.112, 0.096], [[0, 1.362, 0.152], 0.072, 0.07],
    ], (u, a) => 0.002 * Math.sin(a * 11) * step(1.9, 0.3, u) + 0.005 * step(0.42, 0.3, u), { flat: true });
    const sleeve = (sg) => {
      const [s, e, h] = [J.shoulder, J.elbow, J.hand].map((p) => flip(p, sg));
      return loft([
        [add(s, [-sg * 0.04, 0.0, 0.005]), 0.06, 0.066], [mix(s, e, 0.22), 0.07, 0.074], [mix(s, e, 0.6), 0.068, 0.07],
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
  parts.push({ f: cardigan, lo: [-0.36, 0.92, -0.14], hi: [0.36, 1.39, 0.47], h: 0.0102, col: 'd9a03f', bones: BODY, loose: (p) => 0.3 * step(1.0, 0.94, p[1]) * step(0.2, 0.4, p[2]) });
  for (const sg of sides) {
    const [e, h] = [flip(J.elbow, sg), flip(J.hand, sg)];
    parts.push({ f: loft([[mix(e, h, 0.71), 0.043, 0.044], [mix(e, h, 0.77), 0.043, 0.044], [mix(e, h, 0.84), 0.037, 0.037]], (u, a) => 0.0018 * Math.sin(a * 14), { flat: true }), ...box(mix(e, h, 0.77), 0.065), h: 0.0066, col: 'b97f2c', bones: BODY });
    const palm = add(h, [0, 0.018, 0.006]);
    const fingers = [0, 1, 2, 3].map((i) => {
      const a = add(h, [sg * 0.004, 0.024, -0.03 + i * 0.017]);
      return all(0.005, cone(a, add(a, [sg * 0.024, -0.014, 0]), 0.0108, 0.0104), cone(add(a, [sg * 0.024, -0.014, 0]), add(a, [sg * 0.014, -0.036, 0]), 0.0104, 0.009));
    });
    parts.push({ f: all(0.014, loft([[mix(e, h, 0.72), 0.03, 0.03], [mix(e, palm, 0.93), 0.024, 0.021]]), ball(palm, [0.025, 0.021, 0.042]), cone(palm, add(h, [-sg * 0.026, -0.008, -0.03]), 0.0125, 0.0095), all(0.004, ...fingers)), ...box(add(h, [0, 0, 0.02]), 0.1), h: 0.0064, col: 'e6b797', kind: 0.5, bones: BODY });
  }
  parts.push({ f: both((p) => Math.abs(cardigan(p) - 0.004) - 0.0065, ball([0, 1.335, 0.165], [0.128, 0.06, 0.128]), 0.006), lo: [-0.15, 1.25, 0.0], hi: [0.15, 1.42, 0.32], h: 0.0078, col: 'f2ebdd', bones: BODY });
  // --- The skirt over her knees, its hem, the apron.
  const SKIRT = skirt(J);
  const rings = [[[0, 1.02, 0.248], 0.165, 0.155], [[0, 0.95, 0.24], 0.205, 0.205], [[0, 0.86, 0.205], 0.232, 0.272], [[0, 0.73, 0.165], 0.25, 0.32], [[0, 0.59, 0.15], 0.272, 0.342], [[0, 0.475, 0.15], 0.292, 0.352]];
  const pleats = (u, a) => (0.013 * Math.sin(a * 15 + 0.7 * Math.sin(a * 2)) + 0.013 * Math.sin(a * 6 + 1)) * step(0.4, 3.6, u);
  const cloth = loft(rings, pleats, { flat: true });
  const swirl = (p) => 0.6 * clamp((0.8 - p[1]) / 0.34) * step(0.05, 0.35, p[2]);
  // Drawn row by row, so that the hem's stripe runs clean.
  const ring = (u) => {
    const i = Math.min(Math.floor(u), rings.length - 2);
    const [a, b, c, d] = [Math.max(i - 1, 0), i, i + 1, Math.min(i + 2, rings.length - 1)].map((x) => [...rings[x][0], rings[x][1], rings[x][2]]);
    const t = u - i;
    return a.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3));
  };
  const drape = (u, a, more) => {
    const [x, y, z, rx, rz] = ring(clamp(u, 0, 5));
    const m = pleats(u, a) + more;
    return [x + Math.cos(a) * (rx + m), y - Math.max(u - 5, 0) * 0.115, z + Math.sin(a) * (rz + m)];
  };
  const TAU = Math.PI * 2;
  parts.push({ mesh: sheet(132, 24, (u, v) => drape(v * 5, u * TAU, 0)), col: (p, n, q) => (q[1] > 0.89 && q[1] < 0.94 ? '9db4d6' : '46618f'), bones: SKIRT, loose: swirl });
  parts.push({ mesh: sheet(132, 3, (u, v) => drape(4.4 + v * 0.88, u * TAU, -0.012)), col: 'f0e8d8', bones: SKIRT, loose: swirl });
  // The apron, in front.
  parts.push({ mesh: sheet(40, 18, (u, v) => drape(0.25 + v * 3.9, -Math.PI / 2 + (u - 0.5) * (1.5 + 0.7 * v), 0.012), { ring: false }), col: (p) => 'ece3cf', bones: SKIRT, line: false });
  const tie = 1.043;
  parts.push({ f: both((p) => Math.abs(cardigan(p) - 0.003) - 0.0075, (p) => Math.abs(p[1] - tie - 0.004 * Math.sin(p[0] * 30)) - 0.0185, 0.006), lo: [-0.23, 1.0, 0.0], hi: [0.23, 1.09, 0.46], h: 0.0078, col: 'f4ecdb', bones: trunk(J) });
  // The bow, and its two ends.
  const B = [0, tie, 0.424];
  const loop = (sg) => {
    const o = loft([[add(B, [sg * 0.006, 0, 0.004]), 0.012, 0.013], [add(B, [sg * 0.05, 0.026, 0.022]), 0.022, 0.034], [add(B, [sg * 0.1, 0.03, 0.022]), 0.02, 0.042], [add(B, [sg * 0.13, 0.012, 0.012]), 0.012, 0.03]], null, { right: [0, 0, 1] });
    return cut(o, ball(add(B, [sg * 0.12, 0.022, 0.03]), [0.034, 0.02, 0.03]), 0.012);
  };
  const end = (sg) => ribbon((t) => add(B, [sg * (0.008 + 0.06 * t), -0.006 - 0.2 * t, 0.012 + 0.065 * Math.sin(t * 1.9)]), (t) => 0.011 + 0.02 * Math.sqrt(t), 0.0055, [0, 0.3, 1], 18);
  const inBow = (p) => clamp(0.75 * step(0.0, 0.2, B[1] - p[1]) + 0.35 * step(0.03, 0.13, Math.abs(p[0])));
  parts.push({ f: all(0.008, loop(1), loop(-1), ball(add(B, [0, 0, 0.012]), [0.02, 0.022, 0.018])), ...box(add(B, [0, 0.01, 0.015]), 0.16), h: 0.0072, col: 'f7f0e1', bones: only(BONE.hips), loose: inBow });
  for (const sg of sides) parts.push({ mesh: end(sg), col: 'f4ecdb', bones: only(BONE.hips), loose: inBow });
  // --- Stockings and laced shoes.
  const LEG = leg(J);
  for (const sg of sides) {
    const [k, a] = [flip(J.knee, sg), flip(J.ankle, sg)];
    parts.push({ f: loft([[add(k, [0, 0.03, 0]), 0.055, 0.055], [mix(k, a, 0.35), 0.05, 0.056], [mix(k, a, 0.75), 0.036, 0.04], [a, 0.032, 0.035]]), ...box(mix(k, a, 0.55), 0.27), h: 0.0098, col: 'e2cfb2', bones: LEG });
    const shoe = all(0.03, loft([[add(a, [0, 0.03, 0.006]), 0.037, 0.04], [add(a, [0, -0.035, 0.012]), 0.038, 0.046]], null, { flat: true }), ball(add(a, [0, -0.045, 0.026]), [0.035, 0.032, 0.042]), loft([[add(a, [0, -0.04, -0.01]), 0.035, 0.034], [add(a, [0, -0.054, -0.08]), 0.042, 0.026], [add(a, [0, -0.058, -0.125]), 0.032, 0.02]]), plate(add(a, [0, -0.08, 0.035]), [0.03, 0.02, 0.026], 0.006));
    parts.push({ f: turned(shoe, a, 0, -0.14), ...box(add(a, [0, -0.04, -0.04]), 0.15), h: 0.0076, col: '7a4028', bones: only(BONE.foot[sg > 0 ? 1 : 0]) });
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
  for (const [x, long, seed] of [[0.03, 0.6, 0], [-0.035, 0.44, 2]]) {
    const at = (t) => [x + 0.05 * Math.sin(t * 3 + seed), 1.352 + 0.035 * Math.sin(t * 4.2 + seed) - 0.05 * t, 0.235 + long * t];
    const mesh = ribbon(at, (t) => lerp(0.018, 0.047, step(0, 0.35, t)), 0.0062, (t) => [0.35 * Math.sin(t * 2.5 + seed), 1, 0], 44);
    parts.push({ mesh, col: (p, n, [, t]) => { return (t > 0.8 && t < 0.86) || (t > 0.9 && t < 0.955) ? 'f2dfba' : red; }, bones: trunk(J), loose: (p) => clamp((p[2] - 0.24) / 0.55) });
  }
  // --- Head, white hair, bun, spectacles, hat.
  const c = [0, 1.488, 0.092];
  const K = 1.17;
  const o = (x, y, z) => add(c, [x * K, y * K, z * K]);
  const skinOf = face(c, [0, 1.345, 0.15], K, { old: true });
  parts.push({ ...skinOf, col: 'e9bd9f' });
  parts.push(...features(skinOf.f, c, K, { ink: '3a2a2a', brow: 'cfc8c2', lip: 'a5574a', old: true }));
  const cap = cut(ball(o(0, 0.028, 0.02), [0.104 * K, 0.106 * K, 0.106 * K]), ball(o(0, -0.045, -0.095), [0.09 * K, 0.092 * K, 0.09 * K]), 0.02);
  const swept = sides.flatMap((s) => [
    lock(o(s * 0.09, 0.03, -0.02), o(s * 0.099, -0.03, 0.03), o(s * 0.03, -0.035, 0.115), 0.034 * K),
    lock(o(s * 0.08, 0.06, 0.04), o(s * 0.085, 0.01, 0.085), o(s * 0.02, -0.01, 0.13), 0.036 * K),
    lock(o(s * 0.06, -0.075, 0.065), o(s * 0.045, -0.06, 0.1), o(s * 0.01, -0.03, 0.125), 0.028 * K),
    lock(o(s * 0.093, -0.02, -0.025), o(s * 0.1, -0.06, -0.01), o(s * 0.1, -0.1, 0.015), 0.013 * K),
  ]);
  parts.push({ f: all(0.012, cap, all(0.006, ...swept)), ...box(o(0, 0, 0.02), 0.16), h: 0.0072, col: 'e9e4dc', kind: 1, bones: HEAD });
  const bun = o(0, -0.012, 0.142);
  parts.push({ f: (p) => ball(bun, [0.05 * K, 0.048 * K, 0.042 * K])(p) - 0.003 * Math.sin(Math.atan2(p[1] - bun[1], p[0] - bun[0]) * 2 + Math.hypot(p[0] - bun[0], p[1] - bun[1]) * 230), ...box(bun, 0.08), h: 0.0066, col: 'f1ece4', kind: 1, bones: HEAD });
  parts.push({ mesh: sheet(24, 6, (u, v) => { const a = u * Math.PI * 2; const b = v * Math.PI * 2; const r = 0.032 * K + Math.cos(b) * 0.006; return [bun[0] + Math.cos(a) * r, bun[1] + Math.sin(a) * r, bun[2] - 0.028 * K + Math.sin(b) * 0.007]; }), col: red, bones: HEAD });
  for (const s of sides) {
    const e = o(s * 0.037, -0.002, -0.103);
    parts.push({ mesh: sheet(20, 5, (u, v) => { const a = u * Math.PI * 2; const b = v * Math.PI * 2; const r = 0.027 * K + Math.cos(b) * 0.0022; return [e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r, e[2] + Math.sin(b) * 0.0022 + Math.abs(Math.cos(a)) * 0.006]; }), col: '8a6238', bones: HEAD, line: false, shade: 0 });
  }
  const H = o(0, 0.066, 0.012);
  const crown = (r, y, v, a) => {
    const t = clamp((r - 0.108) / 0.16);
    return [r * (1 + 0.012 * Math.sin(a * 3 + 1) * t), y + t * t * (0.022 * Math.sin(a * 2 + 0.6) + 0.012 * Math.sin(a * 5)) - 0.016 * t * Math.max(Math.sin(a), 0)];
  };
  const line = [[0.0, 0.098], [0.035, 0.098], [0.066, 0.092], [0.09, 0.076], [0.104, 0.05], [0.11, 0.02], [0.113, 0.0], [0.13, -0.005], [0.155, -0.009], [0.18, -0.014], [0.205, -0.021], [0.23, -0.03], [0.252, -0.036], [0.268, -0.037], [0.27, -0.042], [0.262, -0.046], [0.23, -0.04], [0.19, -0.027], [0.15, -0.019], [0.108, -0.014], [0.09, -0.012]];
  parts.push({ mesh: wall(H, line, 1, 1.06, 60, (a, r, y, v) => crown(r, y, v, a)), col: (p) => {
    const r = Math.hypot(p[0] - H[0], (p[2] - H[2]) / 1.06);
    return Math.floor(r * 62) % 2 ? 'ecc877' : 'dfb562';
  }, kind: 1, bones: HEAD, loose: (p) => 0.10 * clamp((Math.hypot(p[0], p[2] - H[2]) - 0.14) / 0.13) });
  const band = [[0.1155, 0.002], [0.118, 0.008], [0.1155, 0.03], [0.110, 0.038], [0.1, 0.036], [0.1, 0.0], [0.1155, 0.002]];
  parts.push({ mesh: wall(H, band, 1, 1.06, 40), col: red, bones: HEAD });
  for (const [x, l] of [[0.012, 0.15], [-0.018, 0.11]]) {
    const q = add(H, [x, 0.014, 0.122]);
    parts.push({ mesh: ribbon((t) => add(q, [x * (1 + t), -0.045 * t * t, l * t]), (t) => 0.012 + 0.012 * t, 0.0048, [0, 1, 0.2], 12), col: red, bones: HEAD, loose: (p) => clamp((p[2] - q[2]) / 0.2) });
  }
  parts.push(...bread());
  const pet = cat();
  parts.push(...pet);
  // Where the spots of her cardigan go: on its skin, in rows.
  const spots = [];
  for (let row = 0; row < 6; row++)
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5 * (row % 2)) / 12) * Math.PI * 2;
      let p = [Math.cos(a) * 0.3, 1.095 + row * 0.041, 0.225 + Math.sin(a) * 0.3];
      const d = norm([-Math.cos(a), 0, -Math.sin(a)]);
      for (let s = 0; s < 40; s++) p = add(p, d.map((x) => x * cardigan(p) * 0.6));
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
  mark(ball(add(h, [0, -0.006, 0.062]), [0.007, 0.005, 0.02]), 'c2645a', add(h, [0, -0.006, 0.062]));
  return out;
}
