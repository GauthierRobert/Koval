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
  g.fillStyle = `rgb(${byte(0.24)},${byte(0.15)},0)`;
  g.fillRect(0, 0, size, size);
  // A few broad darker and lighter patches under the blades (clumps of grass).
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 40;
    const v = 0.18 + rand() * 0.16;
    wrapped(size, x, y, r, (dx, dy) => {
      g.fillStyle = `rgba(${byte(v)},${byte(0.12)},0,0.5)`;
      g.beginPath();
      g.ellipse(x + dx, y + dy, r, r * 0.6, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
  // Blades in layers: the deep ones first, then the middle greens, then the lit ones.
  const layers: [count: number, v0: number, v1: number, w: number][] = [
    [2600, 0.3, 0.48, 1.0],
    [2200, 0.45, 0.68, 0.9],
    [1500, 0.62, 0.86, 0.75],
    [520, 0.82, 1.0, 0.55],
  ];
  for (const [count, v0, v1, wk] of layers) {
    for (let i = 0; i < count; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const h = 12 + rand() * 30 + (rand() < 0.08 ? 25 : 0);
      const w = (1.6 + rand() * 2.8) * wk;
      const lean = (rand() - 0.5) * 0.45 * h;
      const v = v0 + rand() * (v1 - v0);
      const warmTip = 0.25 + rand() * 0.6;
      wrapped(size, x, y, h + Math.abs(lean), (dx, dy) => {
        const rx = x + dx;
        const ry = y + dy;
        const tx = rx + lean;
        const ty = ry - h;
        const grad = g.createLinearGradient(rx, ry, tx, ty);
        grad.addColorStop(0, `rgb(${byte(v * 0.8)},${byte(0.1)},0)`);
        grad.addColorStop(1, `rgb(${byte(Math.min(1, v * 1.12))},${byte(warmTip)},0)`);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(rx - w, ry);
        g.quadraticCurveTo(rx - w * 0.4 + lean * 0.3, ry - h * 0.55, tx, ty);
        g.quadraticCurveTo(rx + w * 0.4 + lean * 0.35, ry - h * 0.5, rx + w, ry);
        g.closePath();
        g.fill();
      });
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
        g.beginPath();
        g.ellipse(x, base - h, 5 + rand() * 3, 4 + rand() * 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return c;
}
