/**
 * Painted textures of the anime look, made once before the ride (a few tens of ms): instead
 * of per-pixel noise, real brush work, as a background painter lays it in gouache.
 *
 * - meadow: grass blades painted in layers, dark to light, each a tapered curved stroke
 *   whose tip is warmer, over a deep base. R is the value (0 deep gap .. 1 sunlit blade),
 *   G the warmth (the tips' yellow). The blades point to the top of the tile (away from the
 *   lens on the ground). It tiles.
 * - leaves: clumps of foliage, each a heap of small leaf dabs lit from above (a lighter top,
 *   a deeper underside), overlapping, the lit ones laid last. R is the value, A the clumps'
 *   cover (0 in the gaps between the outer clumps, used to bite the crowns' edges). It tiles.
 */

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

/** Draws f at the offsets that make it tile (the copies across each edge it crosses). */
function wrapped(
  size: number,
  x: number,
  y: number,
  r: number,
  f: (dx: number, dy: number) => void,
) {
  for (const dx of [-size, 0, size])
    for (const dy of [-size, 0, size]) {
      if (x + dx + r < 0 || x + dx - r > size || y + dy + r < 0 || y + dy - r > size) continue;
      f(dx, dy);
    }
}

const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);

export function bakeMeadow(size = 512): Uint8Array {
  const [, g] = canvas2d(size);
  const rand = rng(7);
  g.fillStyle = `rgb(${byte(0.2)},${byte(0.12)},0)`;
  g.fillRect(0, 0, size, size);
  // Broad lighter and darker swathes, as a painter lays the meadow in before the blades: the
  // light lies on some clumps of grass and not on others. Each blade takes the light of where
  // it stands (a smooth field that tiles).
  const swathes: { x: number; y: number; r: number; k: number }[] = [];
  for (let i = 0; i < 26; i++)
    swathes.push({
      x: rand() * size,
      y: rand() * size,
      r: 40 + rand() * 70,
      k: (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.5),
    });
  const lightAt = (x: number, y: number) => {
    let l = 0;
    for (const w of swathes) {
      // (the nearest copy across each edge, so the field tiles)
      let dx = Math.abs(x - w.x);
      let dy = Math.abs(y - w.y);
      dx = Math.min(dx, size - dx);
      dy = Math.min(dy, size - dy);
      l += w.k * Math.exp(-(dx * dx + dy * dy * 1.6) / (w.r * w.r));
    }
    return Math.max(-1, Math.min(1, l));
  };
  for (const w of swathes)
    wrapped(size, w.x, w.y, w.r, (dx, dy) => {
      const v = 0.22 + 0.12 * w.k;
      g.fillStyle = `rgba(${byte(v)},${byte(0.12)},0,0.45)`;
      g.beginPath();
      g.ellipse(w.x + dx, w.y + dy, w.r * 0.8, w.r * 0.55, 0, 0, Math.PI * 2);
      g.fill();
    });
  const blade = (
    x: number,
    y: number,
    h: number,
    w: number,
    lean: number,
    v: number,
    warmTip: number,
  ) =>
    wrapped(size, x, y, h + Math.abs(lean), (dx, dy) => {
      const rx = x + dx;
      const ry = y + dy;
      const tx = rx + lean;
      const ty = ry - h;
      const grad = g.createLinearGradient(rx, ry, tx, ty);
      grad.addColorStop(0, `rgb(${byte(v * 0.72)},${byte(0.1)},0)`);
      grad.addColorStop(1, `rgb(${byte(Math.min(1, v * 1.12))},${byte(warmTip)},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(rx - w, ry);
      // (bowed: the blade bends the way it leans, more toward its tip)
      g.quadraticCurveTo(rx - w * 0.4 + lean * 0.15, ry - h * 0.6, tx, ty);
      g.quadraticCurveTo(rx + w * 0.4 + lean * 0.2, ry - h * 0.55, rx + w, ry);
      g.closePath();
      g.fill();
    });
  // Tufts in layers, the deep ones first, the lit ones last: each a fan of blades from one
  // root, the middle ones tallest, the outer ones leaning out, some long blades over them.
  const layers: [tufts: number, v0: number, v1: number, w: number][] = [
    [520, 0.26, 0.44, 1.0],
    [440, 0.42, 0.64, 0.9],
    [340, 0.6, 0.86, 0.78],
    [170, 0.8, 1.0, 0.6],
  ];
  for (const [tufts, v0, v1, wk] of layers) {
    for (let i = 0; i < tufts; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const lit = lightAt(x, y);
      const n = 3 + Math.floor(rand() * 5);
      const tall = 16 + rand() * 26;
      const tilt = (rand() - 0.5) * 0.3;
      const tv = v0 + rand() * (v1 - v0);
      for (let j = 0; j < n; j++) {
        const t = n > 1 ? j / (n - 1) - 0.5 : 0;
        const h =
          tall * (1 - Math.abs(t) * 0.7) * (0.75 + rand() * 0.45) + (rand() < 0.06 ? 22 : 0);
        const lean = (t * 0.9 + tilt + (rand() - 0.5) * 0.2) * h;
        const v = Math.max(0, Math.min(1, tv + (rand() - 0.5) * 0.08 + lit * 0.3));
        blade(
          x + t * 6 + (rand() - 0.5) * 2,
          y + (rand() - 0.5) * 3,
          h,
          (1.5 + rand() * 2.4) * wk,
          lean,
          v,
          0.2 + rand() * 0.5 + Math.max(0, lit) * 0.3,
        );
      }
    }
  }
  return new Uint8Array(g.getImageData(0, 0, size, size).data.buffer);
}

export function bakeLeaves(size = 512): Uint8Array {
  const [, g] = canvas2d(size);
  const rand = rng(23);
  // The crown's depths between clumps: deep, and no cover (A = 0).
  g.fillStyle = `rgba(${byte(0.08)},0,0,0)`;
  g.globalCompositeOperation = 'copy';
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'source-over';
  const clumps: { x: number; y: number; r: number; v: number }[] = [];
  for (let i = 0; i < 150; i++)
    clumps.push({ x: rand() * size, y: rand() * size, r: 20 + rand() * 22, v: rand() });
  // The deep ones behind, the lit ones over them.
  clumps.sort((a, b) => a.v - b.v);
  for (const k of clumps) {
    const base = 0.18 + 0.55 * k.v;
    const dabs = 26 + Math.floor(rand() * 14);
    // The clump's own underside first, then dabs from the bottom up (the top lit last).
    const pts: { x: number; y: number; s: number; a: number }[] = [];
    for (let j = 0; j < dabs; j++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * k.r;
      pts.push({
        x: Math.cos(a) * rr,
        y: Math.sin(a) * rr * 0.8,
        s: 4 + rand() * 6,
        a: rand() * Math.PI,
      });
    }
    pts.sort((p, q) => q.y - p.y);
    wrapped(size, k.x, k.y, k.r + 12, (dx, dy) => {
      g.fillStyle = `rgba(${byte(base * 0.55)},0,0,1)`;
      g.beginPath();
      g.ellipse(k.x + dx, k.y + dy + k.r * 0.1, k.r * 0.95, k.r * 0.78, 0, 0, Math.PI * 2);
      g.fill();
      for (const p of pts) {
        // Lighter toward the clump's top: the light falls on it from above.
        const up = -p.y / k.r;
        const v = base * (0.7 + 0.55 * Math.max(0, up + 0.3)) + (rand() - 0.5) * 0.06;
        g.fillStyle = `rgba(${byte(v)},0,0,1)`;
        g.beginPath();
        g.ellipse(k.x + dx + p.x, k.y + dy + p.y, p.s, p.s * 0.6, p.a, 0, Math.PI * 2);
        g.fill();
      }
    });
  }
  return new Uint8Array(g.getImageData(0, 0, size, size).data.buffer);
}

/**
 * The verge's tufts painted (the anime look), on a sheet laid out like `bakeTufts`' (12
 * square cells: 4 grass, 2 tall grass, then pebbles and birds, left empty here): a clump of
 * blades fanning from its foot, deep at the root and lit toward the tips, now and then a few
 * flowers on stems. R is the value, G the warmth, B a flower (0 none, else its kind), A cover.
 */
export function paintTufts(px = 160): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px * 12;
  c.height = px;
  const g = c.getContext('2d')!;
  for (let n = 0; n < 6; n++) {
    const rand = rng(n * 97 + 5);
    const tall = n >= 4;
    const ox = n * px + px / 2;
    const base = px - 3;
    const blades = tall ? 26 : 34;
    const list: { x: number; foot: number; h: number; lean: number; w: number; v: number }[] = [];
    for (let i = 0; i < blades; i++) {
      const spread = (rand() - 0.5) * px * (tall ? 0.5 : 0.62);
      list.push({
        x: ox + spread * 0.55,
        // Feet staggered up the slope of the clump, so it grows out of the meadow and never
        // stands on a ruled line.
        foot: base - px * (0.02 + 0.1 * rand()) * (0.3 + Math.abs(spread) / (px * 0.3)),
        h: px * (tall ? 0.55 + rand() * 0.42 : 0.3 + rand() * 0.5) * (1 - Math.abs(spread) / px),
        lean: spread * (0.6 + rand() * 0.6) + (rand() - 0.5) * px * 0.12,
        w: (tall ? 2.2 : 3.2) + rand() * 2.6,
        v: rand(),
      });
    }
    // The deep ones first, the lit ones over them.
    list.sort((a, b) => a.v - b.v);
    for (const b of list) {
      const foot = b.foot;
      const tx = b.x + b.lean;
      const ty = foot - b.h;
      const grad = g.createLinearGradient(b.x, foot, tx, ty);
      // The root melts into the meadow (half cover, not the deepest value), then deepens.
      grad.addColorStop(0, `rgba(${byte(0.22)},${byte(0.12)},0,0.15)`);
      grad.addColorStop(0.18, `rgba(${byte(0.16)},${byte(0.1)},0,0.9)`);
      grad.addColorStop(0.55, `rgb(${byte(0.3 + 0.45 * b.v)},${byte(0.2)},0)`);
      grad.addColorStop(1, `rgb(${byte(0.5 + 0.5 * b.v)},${byte(0.3 + 0.6 * b.v)},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(b.x - b.w, foot);
      g.quadraticCurveTo(b.x - b.w * 0.3 + b.lean * 0.2, foot - b.h * 0.6, tx, ty);
      g.quadraticCurveTo(b.x + b.w * 0.3 + b.lean * 0.25, foot - b.h * 0.55, b.x + b.w, foot);
      g.closePath();
      g.fill();
    }
    // Flowers on a few clumps: small heads atop thin stems.
    if (n === 1 || n === 3 || n === 5) {
      const heads = 3 + Math.floor(rand() * 4);
      for (let i = 0; i < heads; i++) {
        const x = ox + (rand() - 0.5) * px * 0.55;
        const h = px * (0.45 + rand() * 0.45);
        const kind = 1 + Math.floor(rand() * 5);
        g.strokeStyle = `rgb(${byte(0.35)},${byte(0.15)},0)`;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, base);
        g.quadraticCurveTo(x + 4, base - h * 0.5, x + (rand() - 0.5) * 12, base - h);
        g.stroke();
        g.fillStyle = `rgb(${byte(0.9)},0,${kind * 40})`;
        // (a flower, never a ball on a stick: a daisy's ring of petals, an umbel of florets,
        // or a spike of buds tapering up the stem)
        const fx = x;
        const fy = base - h;
        const shape = i % 3;
        g.beginPath();
        if (shape === 0) {
          const r = 4 + rand() * 2.5;
          const petals = 6 + Math.floor(rand() * 3);
          const turn = rand() * Math.PI;
          for (let p = 0; p < petals; p++) {
            const a = turn + (p / petals) * Math.PI * 2;
            g.moveTo(fx + Math.cos(a) * r * 1.9, fy + Math.sin(a) * r * 0.9);
            g.ellipse(
              fx + Math.cos(a) * r,
              fy + Math.sin(a) * r * 0.5,
              r * 0.95,
              r * 0.4,
              a,
              0,
              Math.PI * 2,
            );
          }
        } else if (shape === 1) {
          for (let p = 0; p < 7; p++) {
            const px2 = fx + (rand() - 0.5) * 11;
            const py2 = fy + (rand() - 0.5) * 5 - 1;
            g.moveTo(px2 + 2.4, py2);
            g.ellipse(px2, py2, 2.4, 2, 0, 0, Math.PI * 2);
          }
        } else {
          for (let p = 0; p < 5; p++) {
            const k = 1 - p / 5;
            const py2 = fy + 10 - p * 4.5;
            g.moveTo(fx + 3.4 * k + 1, py2);
            g.ellipse(fx + (p % 2 ? 1 : -1) * 0.8, py2, 2.4 * k + 1, 2.2, 0, 0, Math.PI * 2);
          }
        }
        g.fill();
      }
    }
  }
  return c;
}

/** Floating islands: how many are painted side by side on the sheet. */
export const ISLES = 3;
/** Each island's cell, in island units (its half-width is 1): x from -1.2 to 1.2, y from 0.8 down to -2.6. */
export const ISLE_BOX = { x: 1.2, top: 0.8, bottom: -2.6 };
/** Where each island's spring spills over its edge (x, island units, on the sun's side). */
export const ISLE_FALL_X = [0.76, 0.82, 0.72];

/**
 * Floating islands painted in gouache, lit from the right (+x; the sky shader mirrors them
 * when the sun is on the left): a grassy cap with a grove, a tapering rock in warm strata turning
 * cool and violet toward its point, a lip of moss hanging over it, roots trailing below, a spring
 * and a little spill of water at the edge where the shader's waterfall pours. RGBA premultiplied,
 * `ISLES` cells side by side of `cell` x 1.5 `cell` px, transparent around each island.
 */
export function bakeIsles(cell = 682): { px: Uint8Array; width: number; height: number } {
  const width = cell * ISLES;
  const height = Math.round((cell * (ISLE_BOX.top - ISLE_BOX.bottom)) / (2 * ISLE_BOX.x));
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const S = cell / (2 * ISLE_BOX.x);
  for (let v = 0; v < ISLES; v++) {
    const rand = rng(101 + v * 17);
    const X = (x: number) => v * cell + (x + ISLE_BOX.x) * S;
    const Y = (y: number) => (ISLE_BOX.top - y) * S;
    const top = (x: number) => 0.1 * Math.sqrt(Math.max(0, 1 - x * x));
    const depth = 1.55 + 0.45 * rand();
    // The underside, ragged: a slow wander and a few crags.
    const N = 90;
    const bot: number[] = [];
    let walk = 0;
    for (let i = 0; i <= N; i++) {
      const x = -1 + (2 * i) / N;
      walk = walk * 0.85 + (rand() - 0.5) * 0.09;
      bot.push(top(x) - depth * Math.pow(Math.max(0, 1 - Math.abs(x)), 1.25) * (1 + walk) - 0.06);
    }
    const xs = (i: number) => -1 + (2 * i) / N;
    const outline = () => {
      g.beginPath();
      for (let i = 0; i <= N; i++) g.lineTo(X(xs(i)), Y(top(xs(i)) - 0.02));
      for (let i = N; i >= 0; i--) g.lineTo(X(xs(i)), Y(bot[i]));
      g.closePath();
    };
    const tip = Math.min(...bot);
    // Roots trailing from the underside, behind the rock's edge.
    for (let r = 0; r < 18; r++) {
      const i = 8 + Math.floor(rand() * (N - 16));
      const x0 = xs(i);
      const len = 0.07 + rand() * 0.22 * (1 - Math.abs(x0));
      const sway = (rand() - 0.5) * 0.16;
      g.strokeStyle = rand() < 0.5 ? '#5a4436' : '#6e5442';
      g.lineCap = 'round';
      for (const [w, k] of [
        [4.5, 0.55],
        [2.6, 1],
      ] as const) {
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(X(x0), Y(bot[i] + 0.04));
        g.quadraticCurveTo(
          X(x0 + sway),
          Y(bot[i] - len * 0.5),
          X(x0 + sway * 0.4),
          Y(bot[i] - len * k),
        );
        g.stroke();
      }
      if (rand() < 0.4) {
        g.fillStyle = '#5f8a4a';
        g.beginPath();
        g.ellipse(X(x0 + sway * 0.4), Y(bot[i] - len * 0.6), 4, 2.5, 0.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    // The rock: a warm earth base, strata laid across in loaded strokes.
    g.save();
    outline();
    g.fillStyle = '#9c8468';
    g.fill();
    g.clip();
    const earths = ['#b19674', '#8d7459', '#a6886a', '#c2a582', '#7d6a5c', '#9b7d63'];
    for (let s = 0; s < 70; s++) {
      const y = 0.05 - rand() * (depth + 0.1);
      const x = -1.1 + rand() * 2.2;
      g.strokeStyle = earths[Math.floor(rand() * earths.length)];
      g.globalAlpha = 0.35 + rand() * 0.35;
      g.lineWidth = 5 + rand() * 16;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(X(x), Y(y));
      g.quadraticCurveTo(
        X(x + 0.2),
        Y(y + (rand() - 0.5) * 0.06),
        X(x + 0.25 + rand() * 0.35),
        Y(y + (rand() - 0.5) * 0.08),
      );
      g.stroke();
    }
    g.globalAlpha = 1;
    // Cracks, dark and short, following the strata.
    g.strokeStyle = 'rgba(70,52,46,0.55)';
    g.lineWidth = 1.6;
    for (let s = 0; s < 22; s++) {
      const x = -0.8 + rand() * 1.6;
      const y = -0.1 - rand() * depth * 0.7;
      g.beginPath();
      g.moveTo(X(x), Y(y));
      g.lineTo(X(x + 0.06 + rand() * 0.1), Y(y - 0.02 - rand() * 0.08));
      g.lineTo(X(x + 0.1 + rand() * 0.12), Y(y - 0.1 - rand() * 0.1));
      g.stroke();
    }
    // The side away from the sun in cool shade; the point deep violet.
    let gr = g.createLinearGradient(X(-1), 0, X(0.45), 0);
    gr.addColorStop(0, 'rgba(66,70,122,0.55)');
    gr.addColorStop(1, 'rgba(66,70,122,0)');
    g.fillStyle = gr;
    g.fillRect(v * cell, 0, cell, height);
    gr = g.createLinearGradient(0, Y(-0.05), 0, Y(tip));
    gr.addColorStop(0, 'rgba(80,84,140,0)');
    gr.addColorStop(0.55, 'rgba(84,76,118,0.3)');
    gr.addColorStop(1, 'rgba(78,62,92,0.5)');
    g.fillStyle = gr;
    g.fillRect(v * cell, 0, cell, height);
    // Warm light on the sunward flank.
    gr = g.createLinearGradient(X(0.35), 0, X(1), 0);
    gr.addColorStop(0, 'rgba(255,214,160,0)');
    gr.addColorStop(1, 'rgba(255,214,160,0.4)');
    g.fillStyle = gr;
    g.fillRect(v * cell, 0, cell, height);
    g.restore();
    // A thin painted edge round the rock, lit on the sun's side.
    outline();
    g.strokeStyle = 'rgba(64,50,58,0.55)';
    g.lineWidth = 2;
    g.stroke();
    // The lip of moss and grass hanging over the rock, in drips.
    g.fillStyle = '#4f7a3c';
    g.beginPath();
    for (let i = 0; i <= N; i++) g.lineTo(X(xs(i)), Y(top(xs(i)) + 0.005));
    for (let i = N; i >= 0; i--) {
      const x = xs(i);
      const drip = rand() < 0.18 ? 0.03 + rand() * 0.09 : 0.02 + rand() * 0.02;
      g.lineTo(X(x), Y(top(x) - 0.07 - drip * (1 - x * x)));
    }
    g.closePath();
    g.fill();
    // The grassy cap, lit toward the sun.
    gr = g.createLinearGradient(X(-1), 0, X(1), 0);
    gr.addColorStop(0, '#5f8c44');
    gr.addColorStop(1, '#a6c862');
    g.fillStyle = gr;
    g.beginPath();
    for (let i = 0; i <= N; i++) g.lineTo(X(xs(i)), Y(top(xs(i)) + 0.025));
    for (let i = N; i >= 0; i--) g.lineTo(X(xs(i)), Y(top(xs(i)) - 0.045));
    g.closePath();
    g.fill();
    // The spring at the edge and its spill over the lip (the shader pours the fall from there).
    const fx = ISLE_FALL_X[v];
    g.fillStyle = '#8fc6e0';
    g.beginPath();
    g.ellipse(X(fx + 0.06), Y(top(fx) - 0.005), 0.1 * S, 0.018 * S, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(244,250,255,0.95)';
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.ellipse(
        X(fx + (rand() - 0.5) * 0.06),
        Y(top(fx) - 0.04 - rand() * 0.06),
        2.5 + rand() * 3,
        1.8 + rand() * 2,
        0,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
    // The grove: crowns heaped up, dark dabs under, mid, lit dabs on the sun's side.
    const trees: { x: number; r: number; pine: boolean; deep: boolean }[] = [];
    for (let t = 0; t < 15 + 2 * v; t++) {
      const x = (rand() - 0.5) * 1.6;
      if (Math.abs(x - fx) < 0.12) continue;
      trees.push({
        x,
        r: (0.1 + 0.15 * rand()) * (1 - 0.45 * Math.abs(x)),
        pine: rand() < 0.2,
        deep: rand() < 0.3,
      });
    }
    trees.sort((a, b) => b.r - a.r);
    for (const t of trees) {
      const base = top(t.x);
      const cy = base + t.r * (t.pine ? 1.5 : 0.95);
      g.strokeStyle = '#5b4232';
      g.lineWidth = Math.max(2, t.r * S * 0.18);
      g.beginPath();
      g.moveTo(X(t.x), Y(base));
      g.lineTo(X(t.x), Y(cy - t.r * 0.3));
      g.stroke();
      const [dark, mid, lit] = t.deep
        ? ['#22493f', '#2f6552', '#5c9670']
        : ['#2e5a32', '#4e8a3e', '#9cc861'];
      if (t.pine) {
        for (let k = 0; k < 4; k++) {
          const yb = base + t.r * (0.3 + k * 0.55);
          const hw = t.r * (0.75 - k * 0.15);
          for (const [col, dx] of [
            [dark, 0],
            [lit, 0.35],
          ] as const) {
            g.fillStyle = col;
            g.beginPath();
            g.moveTo(X(t.x + (dx ? 0 : -hw)), Y(yb));
            g.lineTo(X(t.x + (dx ? hw : 0)), Y(yb));
            g.lineTo(X(t.x), Y(yb + t.r * 0.9));
            g.closePath();
            g.fill();
          }
        }
        continue;
      }
      const dab = (
        col: string,
        n: number,
        ox: number,
        oy: number,
        spread: number,
        size: number,
      ) => {
        g.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const a = rand() * Math.PI * 2;
          const d = Math.sqrt(rand()) * spread;
          g.beginPath();
          g.ellipse(
            X(t.x + ox * t.r + Math.cos(a) * d * t.r),
            Y(cy + oy * t.r + Math.sin(a) * d * t.r * 0.85),
            t.r * S * size * (0.7 + rand() * 0.5),
            t.r * S * size * (0.55 + rand() * 0.35),
            rand() * Math.PI,
            0,
            Math.PI * 2,
          );
          g.fill();
        }
      };
      dab(dark, 14, -0.08, -0.08, 0.85, 0.42);
      dab(mid, 12, 0.12, 0.1, 0.65, 0.36);
      dab(lit, 9, 0.35, 0.32, 0.38, 0.26);
    }
    // Flowers in the grass: a few pale and pink specks.
    for (let f = 0; f < 26; f++) {
      const x = (rand() - 0.5) * 1.8;
      g.fillStyle = rand() < 0.5 ? '#f6efe0' : '#f1a6b8';
      g.beginPath();
      g.arc(X(x), Y(top(x) - 0.01 + rand() * 0.02), 1.8 + rand() * 1.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  const px = new Uint8Array(g.getImageData(0, 0, width, height).data.buffer.slice(0));
  // (premultiplied, so the texture filters cleanly at the island's edge)
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3] / 255;
    px[i] = Math.round(px[i] * a);
    px[i + 1] = Math.round(px[i + 1] * a);
    px[i + 2] = Math.round(px[i + 2] * a);
  }
  return { px, width, height };
}
