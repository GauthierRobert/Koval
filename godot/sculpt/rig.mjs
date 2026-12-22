/** The joints both riders share, and how a skin follows them. */
import { add, clamp, cross, dot, flip, len, mix, mul, norm, step, sub } from './kit.mjs';

export const BONE = {
  bike: 0, hips: 1, chest: 2, head: 3,
  arm: [4, 5], fore: [6, 7], thigh: [8, 9], shin: [10, 11], foot: [12, 13], pet: 14, hand: [15, 16],
}; // left, right
const BB = [0, 0.3, 0.06];

/** Where the middle joint of a limb stands, bent towards `way`. */
export function bend(a, c, la, lb, way) {
  const d = sub(c, a);
  const l = Math.min(len(d), la + lb - 0.002);
  const z = norm(d);
  const x = (la * la - lb * lb + l * l) / (2 * l);
  const f = norm(sub(way, mul(z, dot(way, z))));
  return add(add(a, mul(z, x)), mul(f, Math.sqrt(Math.max(la * la - x * x, 0))));
}

export function rig({ hip, thigh, shin, waist, neck, shoulder, elbow, hand }) {
  // The legs are modelled half bent, feet at the height of the bottom bracket.
  const ankle = [hip[0] + 0.03, BB[1] + 0.085, BB[2] + 0.055];
  const knee = bend(hip, ankle, thigh, shin, [0.12, 0, -1]);
  return { hip, knee, ankle, waist, neck, shoulder, elbow, hand, thigh, shin };
}

const past = (p, at, dir, lo, hi) => step(lo, hi, dot(sub(p, at), dir));

export const only = (b) => () => [[b, 1]];

/** Trunk: hips below the waist, chest above. */
export const trunk = (j, soft = 0.1) => (p) => {
  const t = past(p, j.waist, norm(sub(j.neck, [0, j.hip[1], j.hip[2]])), -soft, soft);
  return [
    [BONE.hips, 1 - t],
    [BONE.chest, t],
  ];
};
const scale = (list, k) => list.map(([b, w]) => [b, w * k]);

/** A leg's cloth or skin; `soft` widens the hinge at the knee. */
export const leg = (j, { soft = 0.05, foot = true } = {}) => (p) => {
  const i = p[0] < 0 ? 0 : 1;
  const sg = i ? 1 : -1;
  const [h, k, a] = [flip(j.hip, sg), flip(j.knee, sg), flip(j.ankle, sg)];
  const up = norm(sub(k, h));
  const down = norm(sub(a, k));
  const t1 = past(p, add(h, mul(up, 0.03)), up, -0.07, 0.1) * step(0, 0.03, Math.abs(p[0]));
  const t2 = past(p, k, norm(add(up, down)), -soft, soft);
  const t3 = foot ? past(p, a, norm(add(down, [0, -0.3, -0.6])), -0.03, 0.03) * t2 : 0;
  return [
    [BONE.hips, 1 - t1],
    [BONE.thigh[i], t1 * (1 - t2)],
    [BONE.shin[i], t1 * t2 * (1 - t3)],
    [BONE.foot[i], t1 * t2 * t3],
  ];
};

/** Trunk and sleeves in one skin. */
export const upper = (j, { soft = 0.045, reach = 0.05 } = {}) => {
  const body = trunk(j);
  return (p) => {
    const i = p[0] < 0 ? 0 : 1;
    const sg = i ? 1 : -1;
    const [s, e, h] = [flip(j.shoulder, sg), flip(j.elbow, sg), flip(j.hand, sg)];
    const up = norm(sub(e, s));
    const down = norm(sub(h, e));
    // Only what lies along the arm follows it: the flank hangs below the shoulder too.
    const along = (a, b) => {
      const v = sub(b, a);
      return len(sub(p, mix(a, b, clamp(dot(sub(p, a), v) / dot(v, v)))));
    };
    const mine = step(0.112, 0.074, Math.min(along(s, e), along(e, h)));
    const t1 = past(p, s, norm(add(up, [sg * 0.55, 0, 0])), -reach, reach) * mine;
    const t2 = past(p, e, norm(add(up, down)), -soft, soft) * t1;
    const t3 = past(p, h, down, -0.05, -0.015) * t2;
    return [
      ...scale(body(p), 1 - t1),
      [BONE.arm[i], t1 - t2],
      [BONE.fore[i], t2 - t3],
      [BONE.hand[i], t3],
    ];
  };
};

/** Skirt: hangs from the hips, carried by the thighs in front. */
export const skirt = (j) => (p) => {
  const u = clamp((j.hip[1] + 0.02 - p[1]) / 0.32);
  const front = step(j.hip[2] + 0.1, j.hip[2] - 0.12, p[2]);
  const side = step(-0.1, 0.1, p[0]);
  const w = u * (0.12 + 0.80 * front);
  return [
    [BONE.hips, 1 - w],
    [BONE.thigh[0], w * (1 - side)],
    [BONE.thigh[1], w * side],
  ];
};
export const place = (o, x, y, z) => (p) => {
  // A place told in the frame (o; x, y, z).
  const q = sub(p, o);
  return [dot(q, x), dot(q, y), dot(q, z)];
};
export { cross, mix };
