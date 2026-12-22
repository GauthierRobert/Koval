/**
 * A small sculptor: figures are modelled as soft volumes that melt into each other (signed
 * distances), turned into one skin a part, with the shade of its own folds and the bones that
 * move it worked out once here. The ride only loads the result (baked/figures.bin).
 */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / Math.max(len(a), 1e-9));
export const mix = (a, b, t) => add(a, mul(sub(b, a), t));
export const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const lerp = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The same on the other side of the body. */
export const flip = (p, sg) => [p[0] * sg, p[1], p[2]];

// --- Volumes: functions of a place, negative inside ------------------------------------------

/** Two distances melted together over `k`. */
export const melt = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
export const all =
  (k, ...f) =>
  (p) => {
    let d = f[0](p);
    for (let i = 1; i < f.length; i++) d = melt(d, f[i](p), k);
    return d;
  };
/** What of `a` lies outside `b`. */
export const cut = (a, b, k) => (p) => -melt(-a(p), b(p), k);
/** What `a` and `b` share. */
export const both = (a, b, k) => (p) => -melt(-a(p), -b(p), k);

/** A ribbon along `at(t)`: `wide(t)` half its width, `thick` half its thickness. */
export function ribbon(at, wide, thick, face = [0, 1, 0], n = 30) {
  return sheet(10, n, (u, v) => {
    const t = clamp(v);
    const c = at(t);
    const z = norm(sub(at(Math.min(t + 0.01, 1)), at(Math.max(t - 0.01, 0))));
    const f = typeof face === 'function' ? face(t) : face;
    const x = norm(cross(z, f));
    const y = cross(x, z);
    const end = v <= 0 || v >= 1 ? 0.02 : 1;
    const a = u * Math.PI * 2;
    return add(c, add(mul(x, Math.cos(a) * wide(t) * (end === 1 ? 1 : 0.98)), mul(y, Math.sin(a) * thick * end)));
  }, { out: -1 });
}

/** Turns a volume about `at` by an angle around an axis (0 x, 1 y, 2 z). */
export const turned = (f, at, axis, angle) => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const i = (axis + 1) % 3;
  const j = (axis + 2) % 3;
  return (p) => {
    const q = sub(p, at);
    const r = [...q];
    r[i] = c * q[i] + s * q[j];
    r[j] = -s * q[i] + c * q[j];
    return f(add(r, at));
  };
};
export const ball = (c, r) => (p) => {
  const q = sub(p, c);
  const a = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]);
  const b = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return b < 1e-6 ? -Math.min(...r) : (a * (a - 1)) / b;
};
export const cone = (a, b, ra, rb) => {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  return (p) => {
    const q = sub(p, a);
    const t = clamp(dot(q, ab) / l2);
    return len(sub(q, mul(ab, t))) - lerp(ra, rb, t);
  };
};
export const plate = (c, h, r) => (p) => {
  const q = [0, 1, 2].map((i) => Math.abs(p[i] - c[i]) - h[i] + r);
  return len(q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

const spline = (a, b, c, d, t) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);

/**
 * A sleeve, a trunk, a lock of hair: oval rings [centre, half width, half depth] along a smooth
 * line. `more(u, angle)` swells it; angle 0 is its right, PI/2 its back or top.
 */
export function loft(rings, more = null, { sub: n = 6, right = [1, 0, 0], flat = false } = {}) {
  const at = (i) => rings[clamp(i, 0, rings.length - 1)];
  const pts = [];
  for (let i = 0; i < rings.length - 1; i++)
    for (let s = 0; s < n || (i === rings.length - 2 && s === n); s++) {
      const t = s / n;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      pts.push({
        c: [0, 1, 2].map((k) => spline(a[0][k], b[0][k], c[0][k], d[0][k], t)),
        x: Math.max(spline(a[1], b[1], c[1], d[1], t), 0.001),
        y: Math.max(spline(a[2], b[2], c[2], d[2], t), 0.001),
        u: i + t,
      });
    }
  let r = right;
  const seg = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const v = sub(pts[i + 1].c, pts[i].c);
    const z = norm(v);
    r = norm(sub(r, mul(z, dot(r, z))));
    let up = cross(z, r);
    if (i === 0 ? up[2] + up[1] < 0 : dot(up, seg[i - 1].up) < 0) up = mul(up, -1);
    seg.push({ a: pts[i], b: pts[i + 1], v, l2: dot(v, v), r, up, z });
  }
  const wide = Math.max(...pts.map((p) => Math.max(p.x, p.y)));
  const blur = (wide * 0.32) ** 2; // where the line bends, its pieces are read together
  const f = (p) => {
    let near = 1e9;
    const all = seg.map((s) => {
      const q = sub(p, s.a.c);
      const t = clamp(dot(q, s.v) / s.l2);
      const e = sub(q, mul(s.v, t));
      const d = dot(e, e);
      near = Math.min(near, d);
      return [s, t, q, d];
    });
    let sum = 0;
    let total = 0;
    for (const one of all) {
      const w = Math.exp((near - one[3]) / blur) - 0.05;
      if (w <= 0) continue;
      sum += w * piece(p, ...one);
      total += w;
    }
    return sum / total;
  };
  const piece = (p, s, t, q) => {
    const x = dot(q, s.r);
    const y = dot(sub(q, mul(s.v, t)), s.up);
    const xx = x - dot(mul(s.v, t), s.r);
    const u = lerp(s.a.u, s.b.u, t);
    const m = more ? more(u, Math.atan2(y, xx), p) : 0;
    const rx = lerp(s.a.x, s.b.x, t) + m;
    const ry = lerp(s.a.y, s.b.y, t) + m;
    const a = Math.hypot(xx / rx, y / ry);
    const b = Math.hypot(xx / rx ** 2, y / ry ** 2);
    const d = b < 1e-6 ? -Math.min(rx, ry) : (a * (a - 1)) / b;
    const first = s === seg[0];
    const last = s === seg[seg.length - 1];
    const o = Math.max(first ? -dot(q, s.z) : -1, last ? dot(sub(p, s.b.c), s.z) : -1);
    if (o <= (flat ? -0.012 : 0)) return d;
    return flat ? -melt(-d, -o, 0.012) : Math.hypot(Math.max(d, 0), o) + Math.min(d, 0) * 0.2;
  };
  f.u = (p) => {
    let near = 1e9;
    let u = 0;
    for (const s of seg) {
      const q = sub(p, s.a.c);
      const t = clamp(dot(q, s.v) / s.l2);
      const e = sub(q, mul(s.v, t));
      if (dot(e, e) < near) {
        near = dot(e, e);
        u = lerp(s.a.u, s.b.u, t);
      }
    }
    return u;
  };
  return f;
}

/** Folds of cloth: ridges [from, to, width, height] pushed out of (or, negative, into) `f`. */
export const folds = (f, list) => {
  const l = list.map(([a, b, w, h]) => ({ a, v: sub(b, a), w, h }));
  return (p) => {
    let d = f(p);
    if (d > 0.08) return d;
    for (const { a, v, w, h } of l) {
      const q = sub(p, a);
      const t = clamp(dot(q, v) / dot(v, v));
      const e = len(sub(q, mul(v, t))) / w;
      if (e < 3) d -= h * Math.exp(-e * e) * Math.sin(Math.PI * clamp(t * 0.9 + 0.08));
    }
    return d;
  };
};
/** The same ridges on both sides. */
export const twice = (list) =>
  list.flatMap(([a, b, w, h]) => [
    [a, b, w, h],
    [flip(a, -1), flip(b, -1), w, h],
  ]);

// --- Skins ----------------------------------------------------------------------------------

const slope = (f, p, e) => [
  f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
  f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
  f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
];

/** The skin of a volume inside a box, in squares of about `h` (surface nets). */
export function skin(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 2);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const g = new Float32Array(n[0] * n[1] * n[2]);
  const place = (i, j, k) => [lo[0] + (i - 0.5) * h, lo[1] + (j - 0.5) * h, lo[2] + (k - 0.5) * h];
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        // Far from the skin the distance tells how many cells can be skipped.
        const d = f(place(i, j, k));
        g[at(i, j, k)] = d;
        const jump = Math.floor((Math.abs(d) * 0.5) / h) - 1;
        for (let s = 0; s < jump && i < n[0] - 1; s++) g[at(++i, j, k)] = d;
      }
  const id = new Int32Array(g.length).fill(-1);
  const v = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        const s = [0, 0, 0];
        let c = 0;
        for (let e = 0; e < 12; e++) {
          const ax = e >> 2;
          const o = [0, 0, 0];
          o[(ax + 1) % 3] = e & 1;
          o[(ax + 2) % 3] = (e >> 1) & 1;
          const q = [...o];
          q[ax] = 1;
          const a = g[at(i + o[0], j + o[1], k + o[2])];
          const b = g[at(i + q[0], j + q[1], k + q[2])];
          if (a < 0 === b < 0) continue;
          const t = a / (a - b);
          for (let x = 0; x < 3; x++) s[x] += o[x] + (q[x] - o[x]) * t;
          c++;
        }
        if (!c) continue;
        id[at(i, j, k)] = v.length;
        let p = add(place(i, j, k), mul(s, h / c));
        for (let r = 0; r < 3; r++) {
          const d = f(p);
          const w = slope(f, p, h * 0.1);
          const m = mul(w, 1 / (h * 0.2));
          const move = mul(m, -d / Math.max(dot(m, m), 0.05));
          p = add(p, mul(move, Math.min(1, (h * 0.5) / Math.max(len(move), 1e-9))));
        }
        v.push(p);
      }
  const tri = [];
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++)
        for (let ax = 0; ax < 3; ax++) {
          const o = [i, j, k];
          const q = [...o];
          q[ax]++;
          const a = g[at(...o)];
          if (a < 0 === g[at(...q)] < 0) continue;
          const u = [0, 0, 0];
          const w = [0, 0, 0];
          u[(ax + 1) % 3] = 1;
          w[(ax + 2) % 3] = 1;
          const c = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ].map(([x, y]) => id[at(i - x * u[0] - y * w[0], j - x * u[1] - y * w[1], k - x * u[2] - y * w[2])]);
          if (c.some((x) => x < 0)) continue;
          tri.push(c[0], c[1], c[2], c[0], c[2], c[3]);
        }
  return { v, n: v.map((p) => norm(slope(f, p, h * 0.45))), tri };
}

/** A shape drawn by a function of (u, v) in 0..1, closed around u and, if asked, around v. */
export function sheet(nu, nv, at, { ring = true, out = 1 } = {}) {
  const v = [];
  const n = [];
  const tri = [];
  const uv = [];
  const e = 1e-3;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < nu + (ring ? 0 : 1); i++) {
      const u = i / nu;
      const w = clamp(j / nv, e, 1 - e);
      v.push(at(u, j / nv));
      uv.push([u, j / nv]);
      n.push(
        norm(mul(cross(sub(at(u + e, w), at(u - e, w)), sub(at(u, w + e), at(u, w - e))), out)),
      );
    }
  const row = nu + (ring ? 0 : 1);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = i + j * row;
      const b = ((i + 1) % row) + j * row;
      tri.push(a, b, b + row, a, b + row, a + row);
    }
  return { v, n, tri, uv };
}

/**
 * Panels of another colour, cut into a skin along their edge: each [inside (negative), colour]
 * splits the triangles it crosses, so that a stripe is as sharp as its line.
 */
function panels(m, base, list) {
  const v = m.v.map((p, k) => ({ p, n: m.n[k] }));
  let tri = [];
  for (let t = 0; t < m.tri.length; t += 3) tri.push([m.tri[t], m.tri[t + 1], m.tri[t + 2], base]);
  for (const [g, col] of list) {
    const at = v.map((x) => g(x.p) || 1e-9);
    const mid = new Map();
    const split = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (!mid.has(key)) {
        const t = at[a] / (at[a] - at[b]);
        mid.set(key, v.length);
        v.push({ p: mix(v[a].p, v[b].p, t), n: norm(mix(v[a].n, v[b].n, t)) });
      }
      return mid.get(key);
    };
    const next = [];
    for (const q of tri) {
      const inside = [0, 1, 2].filter((i) => at[q[i]] < 0);
      if (inside.length === 0) next.push(q);
      else if (inside.length === 3) next.push([q[0], q[1], q[2], col]);
      else {
        const one = inside.length === 1 ? inside[0] : [0, 1, 2].find((i) => !inside.includes(i));
        const [a, b, c] = [q[one], q[(one + 1) % 3], q[(one + 2) % 3]];
        const ab = split(a, b);
        const ac = split(a, c);
        const [mine, theirs] = inside.length === 1 ? [col, q[3]] : [q[3], col];
        next.push([a, ab, ac, mine], [ab, b, c, theirs], [ab, c, ac, theirs]);
      }
    }
    tri = next;
  }
  const out = { v: [], n: [], tri: [], tint: [] };
  const seen = new Map();
  for (const q of tri)
    for (const i of q.slice(0, 3)) {
      const key = i + q[3];
      if (!seen.has(key)) {
        seen.set(key, out.v.length);
        out.v.push(v[i].p);
        out.n.push(v[i].n);
        out.tint.push(q[3]);
      }
      out.tri.push(seen.get(key));
    }
  return out;
}

const COARSE = 1.22; // the skins' grain: finer costs weight and shows nothing
const linear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
export const hex = (s) => [0, 2, 4].map((i) => linear(parseInt(s.slice(i, i + 2), 16) / 255));

/**
 * Gathers parts into one figure. A part: { f, lo, hi, h } or { mesh }, `col` (hex, or a function
 * of place and normal), `bones` (place -> [[bone, weight]…]), `loose` (0..1, how much the wind
 * takes it), `line` (false: no ink), `kind` (0 cloth, 0.5 skin, 1 hair and straw).
 */
export function figure(parts, { solids = [], more = {} } = {}) {
  const f = [...parts.filter((q) => q.f && !q.ghost).map((q) => q.f), ...solids];
  const out = { p: [], n: [], c: [], uv: [], uv2: [], b: [], w: [], i: [] };
  for (const part of parts) {
    let m = part.mesh ?? skin(part.f, part.lo, part.hi, (part.h ?? 0.01) * (part.h > 0.006 ? COARSE : 1));
    if (part.panels) m = panels(m, part.col, part.panels);
    const base = out.p.length / 3;
    m.v.forEach((p, k) => {
      const n = m.n[k];
      let shade = 0;
      for (const [d, much] of [[0.012, 0.34], [0.03, 0.28], [0.06, 0.22], [0.11, 0.16]]) {
        const q = add(p, mul(n, d));
        let near = d;
        for (const g of f) near = Math.min(near, g(q));
        shade += ((d - Math.max(near, 0)) / d) * much;
      }
      const col = m.tint ? m.tint[k] : typeof part.col === 'function' ? part.col(p, n, m.uv?.[k]) : part.col;
      const loose = part.loose ? part.loose(p) : 0;
      const w = part
        .bones(p)
        .filter((x) => x[1] > 0.004)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const sum = w.reduce((a, x) => a + x[1], 0);
      while (w.length < 4) w.push([0, 0]);
      out.p.push(...p);
      out.n.push(...n);
      out.c.push(...hex(col), part.line === false ? 0.6 : 1);
      out.uv.push(clamp(shade * (part.shade ?? 1)), loose);
      out.uv2.push(part.kind ?? 0, part.along ? part.along(p) : 0);
      out.b.push(...w.map((x) => x[0]));
      out.w.push(...w.map((x) => x[1] / sum));
    });
    for (let t = 0; t < m.tri.length; t += 3) {
      let [a, b, c] = [m.tri[t], m.tri[t + 1], m.tri[t + 2]];
      const face = cross(sub(m.v[b], m.v[a]), sub(m.v[c], m.v[a]));
      if (len(face) < 1e-12) continue;
      // Front faces are clockwise in Godot.
      if (dot(face, add(add(m.n[a], m.n[b]), m.n[c])) > 0) [b, c] = [c, b];
      out.i.push(base + a, base + b, base + c);
    }
  }
  return { ...out, more };
}

/** A figure as bytes: plain arrays that Godot takes as they are. */
export function pack(figures) {
  const head = {};
  const chunks = [];
  let at = 0;
  const put = (array) => {
    const bytes = Buffer.from(array.buffer);
    chunks.push(bytes);
    at += bytes.length;
    return [at - bytes.length, bytes.length];
  };
  const round = (list, k) => Float32Array.from(list, (x) => Math.round(x * k) / k);
  for (const [name, m] of Object.entries(figures))
    head[name] = {
      p: put(round(m.p, 4096)),
      n: put(round(m.n, 64)),
      c: put(round(m.c, 512)),
      uv: put(round(m.uv, 64)),
      uv2: put(round(m.uv2, 64)),
      b: put(Int32Array.from(m.b)),
      w: put(round(m.w, 64)),
      i: put(Int32Array.from(m.i)),
      more: m.more,
    };
  const json = Buffer.from(JSON.stringify(head));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(json.length);
  return Buffer.concat([size, json, ...chunks]);
}
