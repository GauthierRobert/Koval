/**
 * You: a professional road racer. Low over the bars, back flat, elbows bent; a team jersey cut
 * close, bib shorts, an aero helmet, glasses, tall socks, and legs that have done the miles.
 */
import { add, all, ball, clamp, cone, cut, dot, figure, flip, folds, len, loft, mix, norm, plate, ribbon, step, sub, turned, twice } from './kit.mjs';
import { BONE, leg, only, rig, upper } from './rig.mjs';
import { face, features } from './head.mjs';

const J = rig({
  hip: [0.078, 0.985, 0.25], thigh: 0.435, shin: 0.425,
  waist: [0, 1.105, 0.125], neck: [0, 1.302, -0.17],
  shoulder: [0.158, 1.262, -0.115], elbow: [0.228, 1.06, -0.3], hand: [0.197, 0.985, -0.565],
});
const BODY = upper(J, { soft: 0.04 });
const LEG = leg(J, { soft: 0.045 });
const HEAD = only(BONE.head);
const sides = [1, -1];
const box = (c, r) => ({ lo: sub(c, [r, r, r]), hi: add(c, [r, r, r]) });

const RED = 'd6402f';
const NAVY = '27324a';
const CREAM = 'f3ecdc';
const SKIN = 'd9a07c';

export function young() {
  const parts = [];
  // --- The trunk: from the saddle to the neck, one long arch.
  const spine = [
    [[0, 0.93, 0.315], 0.085, 0.075], [[0, 0.985, 0.282], 0.134, 0.11], [[0, 1.052, 0.212], 0.13, 0.104], [[0, 1.112, 0.122], 0.121, 0.094],
    [[0, 1.168, 0.028], 0.138, 0.103], [[0, 1.222, -0.058], 0.155, 0.103], [[0, 1.262, -0.118], 0.142, 0.085], [[0, 1.288, -0.158], 0.082, 0.062], [[0, 1.306, -0.185], 0.056, 0.053],
  ];
  const by = (a, to, wide) => {
    const d = Math.abs(Math.atan2(Math.sin(a - to), Math.cos(a - to)));
    return Math.max(1 - d / wide, 0);
  };
  const Q = Math.PI / 2;
  const back = loft(spine, (u, a) => {
    const groove = -0.011 * by(a, Q, 0.5) ** 2 * step(1.4, 2.6, u) * step(7, 5.6, u);
    const blades = 0.012 * (by(a, Q - 0.75, 0.55) + by(a, Q + 0.75, 0.55)) * Math.exp(-((u - 5.1) ** 2) * 1.1);
    const lats = 0.009 * (by(a, 0.25, 0.8) + by(a, Math.PI - 0.25, 0.8)) * Math.exp(-((u - 4.3) ** 2) * 0.6);
    return groove + blades + lats;
  }, { flat: true });
  const glutes = all(0.04, ...sides.map((s) => ball([s * 0.06, 0.985, 0.288], [0.081, 0.088, 0.088])));
  // --- Bib shorts, cut at two thirds of the thigh.
  const thigh = (sg, more = 0, to = 0.7) => {
    const [h, k] = [flip(J.hip, sg), flip(J.knee, sg)];
    const rings = [[add(h, [-sg * 0.01, 0, 0.012]), 0.087, 0.1], [mix(h, k, 0.25), 0.084, 0.1], [mix(h, k, 0.5), 0.075, 0.089], [mix(h, k, 0.72), 0.062, 0.071], [mix(h, k, 0.9), 0.05, 0.054], [k, 0.049, 0.05]];
    const n = to < 0.8 ? 4 : 6;
    return loft(rings.slice(0, n).map(([c, x, y]) => [c, x + more, y + more]), (u, a) => 0.007 * by(a, -Q + sg * 0.55, 0.7) * Math.exp(-((u - 2.6) ** 2) * 0.7) + 0.006 * by(a, Q + sg * 0.4, 0.8) * Math.exp(-((u - 1.8) ** 2) * 0.6), { flat: true });
  };
  let shorts = all(0.045, glutes, loft(spine.slice(0, 4), null, { flat: true }), thigh(1, 0.0025), thigh(-1, 0.0025));
  const [k, a, h] = [J.knee, J.ankle, J.hip];
  shorts = folds(shorts, [
    ...twice([
      [add(h, [0.04, 0.03, -0.09]), add(h, [-0.05, -0.05, -0.1]), 0.012, 0.007],
      [add(h, [0.05, 0.0, -0.12]), add(h, [-0.04, -0.075, -0.12]), 0.01, 0.006],
      [add(h, [0.07, -0.05, 0.05]), add(mix(h, k, 0.4), [0.05, 0.0, 0.07]), 0.012, 0.005],
    ]),
    [[0, 1.05, 0.34], [0, 0.9, 0.38], 0.014, -0.014],
  ]);
  parts.push({ f: shorts, lo: [-0.2, 0.6, -0.2], hi: [0.2, 1.17, 0.42], h: 0.0096, col: NAVY, bones: LEG, panels: sides.map((sg) => {
    const down = norm(sub(flip(k, sg), flip(h, sg)));
    const at = mix(flip(h, sg), flip(k, sg), 0.672);
    return [(p) => Math.max(Math.abs(dot(sub(p, at), down)) - 0.011, len(sub(p, at)) - 0.13), RED];
  }) });
  for (const sg of sides) {
    const [hh, kk, aa] = [h, k, a].map((p) => flip(p, sg));
    // Knee, calf in two heads, shin, ankle.
    const shank = loft([[mix(hh, kk, 0.62), 0.064, 0.074], [mix(hh, kk, 0.8), 0.055, 0.061], [kk, 0.0475, 0.05], [mix(kk, aa, 0.16), 0.047, 0.053], [mix(kk, aa, 0.36), 0.05, 0.061], [mix(kk, aa, 0.6), 0.038, 0.044], [mix(kk, aa, 0.85), 0.027, 0.033], [aa, 0.0275, 0.034]],
      (u, t) => 0.0085 * (by(t, Q - 0.62, 0.7) + by(t, Q + 0.62, 0.6)) * Math.exp(-((u - 3.75) ** 2) * 1.3) + 0.006 * by(t, -Q, 0.7) * Math.exp(-((u - 1.9) ** 2) * 5) - 0.004 * by(t, Q, 0.5) * Math.exp(-((u - 2.1) ** 2) * 3));
    parts.push({ f: shank, ...box(mix(kk, aa, 0.35), 0.32), h: 0.0082, col: SKIN, kind: 0.5, bones: LEG });
    const sock = loft([[mix(kk, aa, 0.63), 0.039, 0.0455], [mix(kk, aa, 0.75), 0.0355, 0.041], [mix(kk, aa, 0.9), 0.0295, 0.0355], [add(aa, [0, -0.03, 0.004]), 0.031, 0.039]], null, { flat: true });
    parts.push({ f: sock, ...box(mix(kk, aa, 0.85), 0.13), h: 0.0072, col: CREAM, bones: LEG, panels: [0.675, 0.715].map((t) => [(p) => Math.abs(dot(sub(p, mix(kk, aa, t)), norm(sub(aa, kk)))) - 0.0045, RED]) });
    // Carbon-soled shoes, two dials.
    const foot = only(BONE.foot[sg > 0 ? 1 : 0]);
    const tilt = (f) => turned(f, aa, 0, -0.14);
    const shoe = all(0.03, loft([[add(aa, [0, -0.02, 0.012]), 0.034, 0.043], [add(aa, [0, -0.045, 0.014]), 0.034, 0.046]], null, { flat: true }), ball(add(aa, [0, -0.047, 0.032]), [0.031, 0.031, 0.04]), loft([[add(aa, [0, -0.04, -0.01]), 0.032, 0.033], [add(aa, [0, -0.054, -0.085]), 0.04, 0.0235], [add(aa, [0, -0.06, -0.15]), 0.025, 0.0155]]));
    parts.push({ f: tilt(shoe), ...box(add(aa, [0, -0.045, -0.045]), 0.15), h: 0.0074, col: 'faf4e8', bones: foot });
    parts.push({ f: tilt(all(0.02, plate(add(aa, [0, -0.078, 0.03]), [0.026, 0.0065, 0.032], 0.006), plate(add(aa, [0, -0.08, -0.075]), [0.034, 0.0065, 0.07], 0.006), plate(add(aa, [0, -0.09, -0.07]), [0.022, 0.009, 0.03], 0.004))), ...box(add(aa, [0, -0.085, -0.03]), 0.13), h: 0.007, col: '2b2a30', bones: foot });
    for (const z of [-0.03, -0.075]) parts.push({ f: tilt(ball(add(aa, [sg * (z < -0.05 ? 0.034 : 0.03), -0.03 + z * 0.2, z]), [0.008, 0.011, 0.011])), ...box(add(aa, [sg * 0.032, -0.03 + z * 0.35, z]), 0.03), h: 0.0052, col: RED, bones: foot });
  }
  // --- The jersey, cut close, sleeves to the elbow.
  const sleeve = (sg, more = 0) => {
    const [s, e] = [J.shoulder, J.elbow].map((p) => flip(p, sg));
    return loft([[add(s, [-sg * 0.05, 0.006, 0.0]), 0.052, 0.062], [mix(s, e, 0.06), 0.059, 0.064], [mix(s, e, 0.3), 0.054, 0.058], [mix(s, e, 0.6), 0.047, 0.05], [mix(s, e, 0.8), 0.0435, 0.046]].map(([c, x, y]) => [c, x + more, y + more]), null, { flat: true });
  };
  let jersey = all(0.045, loft(spine.slice(2).map(([c, x, y], i) => [c, x + 0.0055 - 0.0008 * i, y + 0.0055 - 0.0008 * i]), (u, t) => {
    const v = u + 2;
    return -0.011 * by(t, Q, 0.5) ** 2 * step(2.0, 3.0, v) * step(7, 5.6, v) + 0.012 * (by(t, Q - 0.75, 0.55) + by(t, Q + 0.75, 0.55)) * Math.exp(-((v - 5.1) ** 2) * 1.1) + 0.007 * (by(t, 0.25, 0.8) + by(t, Math.PI - 0.25, 0.8)) * Math.exp(-((v - 4.3) ** 2) * 0.6)
      + 0.012 * step(0.35, 0.7, Math.sin(t)) * step(2.05, 2.3, v) * step(3.25, 3.05, v); // the pockets
  }, { flat: true }), sleeve(1), sleeve(-1));
  jersey = folds(jersey, twice([
    [[0.15, 1.25, -0.03], [0.05, 1.17, 0.12], 0.01, 0.007], // stretched from the arm across the back
    [[0.14, 1.2, 0.02], [0.05, 1.13, 0.17], 0.009, 0.007],
    [[0.135, 1.14, 0.06], [0.07, 1.09, 0.2], 0.009, 0.006],
    [[0.14, 1.23, -0.01], [0.075, 1.16, 0.11], 0.007, -0.006],
    [[0.17, 1.21, -0.09], [0.13, 1.18, 0.0], 0.012, -0.011], // the armpit
    [[0.15, 1.2, -0.13], [0.22, 1.17, -0.17], 0.009, 0.007],
    [[0.17, 1.24, -0.14], [0.225, 1.2, -0.2], 0.009, 0.006],
  ]));
  const cutOut = [];
  parts.push({ f: jersey, lo: [-0.3, 0.92, -0.33], hi: [0.3, 1.37, 0.34], h: 0.0092, col: RED, bones: BODY, panels: cutOut });
  // Panels laid on it: a broad pale band between two dark ones over the shoulder blades, dark
  // flanks, cuffs, the hem; pockets with what a long day needs.
  const on = (g, col) => cutOut.push([g, col]);
  const along = norm([0, 0.42, -0.62]);
  const slab = (at, half) => (p) => Math.abs(dot(sub(p, at), along)) - half;
  const notArm = (p) => Math.max(...sides.map((s) => 0.004 - sleeve(s, 0.004)(p)));
  const bandAt = [0, 1.196, -0.012];
  on((p) => Math.max(slab(bandAt, 0.036)(p), notArm(p)), CREAM);
  for (const s of [-1, 1]) on((p) => Math.max(slab(add(bandAt, along.map((x) => x * s * 0.047)), 0.0075)(p), notArm(p)), NAVY);
  const hem = [0, 1.056, 0.207];
  on(slab(hem, 0.011), NAVY);
  for (const sg of sides) {
    const [s, e] = [J.shoulder, J.elbow].map((p) => flip(p, sg));
    const d = norm(sub(e, s));
    const near = (t, half) => (p) => Math.max(Math.abs(dot(sub(p, mix(s, e, t)), d)) - half, sleeve(sg, 0.02)(p));
    on(near(0.755, 0.013), NAVY);
    on(near(0.6, 0.011), CREAM);
  }
  const collar = loft([[[0, 1.284, -0.152], 0.07, 0.06], [[0, 1.306, -0.18], 0.0585, 0.056], [[0, 1.322, -0.196], 0.056, 0.055]], null, { flat: true });
  parts.push({ f: collar, ...box([0, 1.305, -0.18], 0.1), h: 0.0066, col: NAVY, bones: BODY });
  const behind = (p) => 1.02 - p[1] - 0.75 * (p[2] - 0.05) + 0.02; // the back only
  for (const x of [-0.036, 0.036]) on((p) => Math.max(Math.abs(p[0] - x) - 0.0022, slab([0, 1.093, 0.158], 0.046)(p), behind(p)), '9c2b22');
  on((p) => Math.max(slab([0, 1.124, 0.112], 0.0022)(p), Math.abs(p[0]) - 0.1, behind(p)), '9c2b22');
  const pocket = (x, z) => {
    let p = [x, 1.45, z];
    for (let i = 0; i < 50; i++) p = [p[0], p[1] - jersey(p) * 0.6, p[2]];
    return p;
  };
  { // a gel, a folded cape
    const g = pocket(0.066, 0.112);
    parts.push({ f: turned(plate(add(g, [0, 0.012, 0]), [0.011, 0.02, 0.022], 0.006), g, 0, 0.7), ...box(g, 0.05), h: 0.0068, col: 'f0b63e', bones: BODY });
    const c = pocket(-0.062, 0.115);
    parts.push({ f: turned(loft([[add(c, [-0.02, 0.006, 0]), 0.019, 0.019], [add(c, [0.022, 0.008, 0]), 0.018, 0.018]]), c, 0, 0.4), ...box(c, 0.06), h: 0.0076, col: '6fb0b8', bones: BODY });
  }
  { // The race number, pinned low on the back.
    const mid = [0, 1.158, 0.06];
    const local = (p) => [p[0], dot(sub(p, mid), along)];
    on((p) => Math.max(Math.abs(p[0]) - 0.043, slab(mid, 0.031)(p), behind(p)), 'fffaf0');
    const stroke = (g) => on((p) => Math.max(g(...local(p)), behind(p)), '23232b');
    stroke((x, v) => Math.max(Math.abs(v - 0.017) - 0.0042, Math.abs(x) - 0.0165)); // 7
    stroke((x, v) => Math.max(Math.abs(x - 0.0115 - (v - 0.017) * 0.42) - 0.0048, v - 0.018, -0.022 - v));
  }
  // --- Forearms, mitts, hands over the hoods.
  for (const sg of sides) {
    const [s, e, hd] = [J.shoulder, J.elbow, J.hand].map((p) => flip(p, sg));
    const palm = add(hd, [0, 0.018, 0.014]);
    parts.push({ f: loft([[mix(s, e, 0.7), 0.038, 0.041], [e, 0.035, 0.037], [mix(e, hd, 0.22), 0.037, 0.04], [mix(e, hd, 0.5), 0.032, 0.033], [mix(e, hd, 0.8), 0.022, 0.022], [mix(e, palm, 0.95), 0.0235, 0.019]]), ...box(mix(e, hd, 0.35), 0.24), h: 0.0076, col: SKIN, kind: 0.5, bones: BODY });
    const mitt = all(0.014, loft([[mix(e, hd, 0.86), 0.0265, 0.0235], [mix(e, palm, 0.97), 0.0275, 0.0225]], null, { flat: true }), ball(palm, [0.0285, 0.0225, 0.044]));
    parts.push({ f: mitt, ...box(palm, 0.08), h: 0.0064, col: NAVY, bones: BODY });
    const fingers = [0, 1, 2, 3].map((i) => {
      const f = add(hd, [sg * 0.006, 0.02 - i * 0.004, -0.032 + i * 0.0185]);
      return all(0.006, cone(f, add(f, [sg * 0.023, -0.012, -0.004]), 0.0108, 0.0102), cone(add(f, [sg * 0.023, -0.012, -0.004]), add(f, [sg * 0.016, -0.036, -0.002]), 0.0102, 0.0088));
    });
    parts.push({ f: all(0.004, ...fingers, cone(add(palm, [-sg * 0.018, 0, -0.01]), add(hd, [-sg * 0.024, 0.004, -0.055]), 0.0112, 0.009)), ...box(hd, 0.085), h: 0.0062, col: SKIN, kind: 0.5, bones: BODY });
  }
  parts.push(...head());
  return figure(parts, { more: { joints: J } });
}

function head() {
  const c = [0, 1.428, -0.232];
  const K = 0.98;
  const o = (x, y, z) => add(c, [x * K, y * K, z * K]);
  const out = [];
  const skinOf = face(c, [0, 1.298, -0.165], K);
  out.push({ ...skinOf, col: SKIN });
  out.push(...features(skinOf.f, c, K, { ink: '2b2226', brow: '3b2a24', lip: 'a5574a' }).slice(-1));
  // Short hair at the nape, under the helmet.
  out.push({ f: cut(ball(o(0, 0.012, 0.022), [0.094 * K, 0.1 * K, 0.1 * K]), all(0.01, ball(o(0, -0.07, -0.09), [0.12 * K, 0.12 * K, 0.115 * K]), plate(o(0, -0.17, 0.05), [0.2, 0.1 * K, 0.2], 0.01)), 0.012), ...box(o(0, 0.01, 0.02), 0.14), h: 0.0072, col: '4a3026', kind: 1, bones: HEAD });
  // The helmet: long and low, cut off square behind; air goes in between its ribs.
  const m = o(0, 0.052, 0.018);
  const tip = (f) => turned(f, m, 0, 0.1);
  const hull = tip(all(0.05, ball(m, [0.105 * K, 0.088 * K, 0.132 * K]), ball(add(m, [0, 0.012, 0.062]), [0.082 * K, 0.066 * K, 0.105 * K])));
  const below = tip(all(0.03, plate(add(m, [0, -0.145, -0.03]), [0.3, 0.115, 0.17], 0.02), plate(add(m, [0, -0.16, 0.13]), [0.3, 0.118, 0.14], 0.02)));
  const tail = tip(plate(add(m, [0, 0, 0.26]), [0.3, 0.3, 0.11], 0.004));
  const vent = (x, w, from, to) => {
    const arc = [0, 1, 2, 3, 4].map((i) => {
      const t = from + ((to - from) * i) / 4;
      return [add(m, [x * (0.35 + 0.65 * Math.sin(clamp((t + 0.4) / 2.6) * Math.PI)), Math.sin(t) * 0.094 * K, -Math.cos(t) * 0.142 * K]), w * (0.55 + 0.45 * Math.sin((Math.PI * i) / 4)), 0.02];
    });
    return tip(loft(arc, null, { sub: 4 }));
  };
  const vents = all(0.001, ...sides.flatMap((s) => [vent(s * 0.022, 0.0085, 0.42, 1.3), vent(s * 0.058, 0.0085, 0.42, 1.45), vent(s * 0.024, 0.0095, 1.62, 2.45), vent(s * 0.062, 0.0085, 1.75, 2.5)]));
  const shell = cut(cut(cut(hull, below, 0.01), tail, 0.008), vents, 0.006);
  const around = { lo: add(m, [-0.13, -0.09, -0.17]), hi: add(m, [0.13, 0.12, 0.2]) };
  out.push({ f: shell, ...around, h: 0.0066, col: CREAM, kind: 0.9, bones: HEAD, shade: 0.7, panels: [
    [(p) => Math.max(Math.abs(p[0]) - 0.009, m[1] + 0.02 - p[1]), RED],
    [tip((p) => Math.abs(p[1] - m[1] + 0.02) - 0.006), NAVY],
  ] });
  out.push({ f: cut(cut(tip(ball(add(m, [0, 0, 0.012]), [0.096 * K, 0.078 * K, 0.13 * K])), below, 0.01), tail, 0.006), ...around, h: 0.0092, col: '2c2d36', bones: HEAD, line: false });
  // Glasses: one curved lens, their arms along the temples, straps under the ears.
  const y = 0.004;
  const wrap = (t) => {
    const g = (t - 0.5) * 2.25;
    return o(Math.sin(g) * 0.092, y, -0.006 - Math.cos(g) * 0.104);
  };
  out.push({ mesh: ribbon(wrap, (t) => 0.006 + 0.0195 * Math.sin(Math.PI * t) ** 0.45 - 0.006 * Math.exp(-(((t - 0.5) / 0.05) ** 2)), 0.0042, (t) => { const p = sub(wrap(t), o(0, y, 0)); return norm([p[0], 0.0, p[2]]); }, 34), col: (p, n, [, t]) => (t < 0.02 || t > 0.98 ? NAVY : p[1] > o(0, 0.012, 0)[1] ? 'e8823a' : '7a2f4a'), kind: 1, bones: HEAD, shade: 0 });
  for (const s of sides) {
    out.push({ mesh: ribbon((t) => mix(o(s * 0.084, 0.006, -0.05), o(s * 0.09, 0.004, 0.02), t), () => 0.0036, 0.0026, [1, 0, 0], 4), col: NAVY, bones: HEAD, line: false });
    for (const z of [-0.028, 0.03]) out.push({ mesh: ribbon((t) => mix(o(s * 0.09, 0.02, z), o(s * 0.066, -0.075, -0.012), t), () => 0.0042, 0.0022, [1, 0, 0], 8), col: '2c2d36', bones: HEAD, line: false });
  }
  return out;
}
