/**
 * Trees drawn from a seed, so the road is not lined with the same few drawings: broadleaves
 * round, tall or spreading, young ones, spruces, Scots and umbrella pines, birches, poplars,
 * fruit trees in fruit or in blossom, willows. Same frame and the same flat way of drawing as
 * the SVGs of art/ (100 units = the height, foot at 0, light from the upper left): a crown of
 * clumps in three tones (shade, leaf, light), the branches showing between them, a trunk lit
 * on its left, a few leaf strokes in colour. The style pass outlines them like the others.
 *
 * Each variant is an SVG text with its key; `treeFor` picks one for a drawing placed on the
 * road from its kind and where it stands, the hand-drawn file staying among the choices (the
 * oak with its owl and swing only now and then).
 */
import { Season, seasonColour } from '../sketch/sketch-seasons';
import { hash2 } from './gl-solids';

type Rng = () => number;

function rng(seed: number): Rng {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** shade, leaf, light, highlight, leaf strokes */
type Greens = [string, string, string, string, string];
const GREENS: Record<string, Greens> = {
  fresh: ['#4f7d43', '#6f9e4c', '#9cc26a', '#c4dc8e', '#3b5f34'],
  deep: ['#3a6040', '#527c4d', '#7aa265', '#a6c788', '#2a472e'],
  olive: ['#5c6a38', '#7b8848', '#a3ad68', '#c8ce90', '#434d28'],
  teal: ['#3d685a', '#578870', '#84ab8b', '#b0cdab', '#2c4c42'],
  lime: ['#67873a', '#87a94a', '#b2cd6c', '#d6e598', '#4b6829'],
  silver: ['#667a5e', '#879a7c', '#adbda0', '#d0dbc2', '#4c5c46'],
  turning: ['#8b6a2c', '#b18c3c', '#d5b65c', '#ecd78c', '#6a4f22'],
  copper: ['#5b3537', '#7a4a48', '#a06a5e', '#c49282', '#432628'],
  spruce: ['#25443c', '#355d4e', '#4f7a63', '#729a7c', '#1b332c'],
  pine: ['#38553a', '#4d7048', '#6f9160', '#93b17c', '#2a4129'],
  birch: ['#73903f', '#93b052', '#bcd277', '#dce8a6', '#577030'],
  willow: ['#6d8247', '#8fa35c', '#b6c57f', '#d7e0a8', '#52633a'],
};

/** base, light side, shade side */
type Bark = [string, string, string];
const BARKS: Bark[] = [
  ['#8f6b4a', '#c9a67e', '#6e5446'],
  ['#7d6a58', '#ab9a84', '#5c4c40'],
  ['#8a8278', '#b8afa2', '#5e574f'],
  ['#6f5440', '#a3825f', '#4f3b2e'],
];
const BIRCH_BARK: Bark = ['#e8e1d2', '#f7f2e6', '#b9b2a4'];
const PINE_BARK: Bark = ['#b0703f', '#d69a62', '#7e4b2a'];

const f1 = (n: number) => Math.round(n * 10) / 10;

class Svg {
  readonly parts: string[] = [];
  minX = 0;
  maxX = 0;
  minY = 0;

  private see(x: number, y: number, r = 0): void {
    this.minX = Math.min(this.minX, x - r);
    this.maxX = Math.max(this.maxX, x + r);
    this.minY = Math.min(this.minY, y - r);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, fill: string, extra = ''): void {
    this.see(cx - rx, cy - ry);
    this.see(cx + rx, cy + ry);
    this.parts.push(
      `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}"${extra}/>`,
    );
  }

  poly(points: [number, number][], fill: string): void {
    for (const [x, y] of points) this.see(x, y);
    const p = points.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ');
    this.parts.push(`<polygon points="${p}" fill="${fill}"/>`);
  }

  line(points: [number, number][], stroke: string, width: number): void {
    for (const [x, y] of points) this.see(x, y, width);
    const p = points.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ');
    this.parts.push(
      `<polyline points="${p}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }

  text(heightM: number): string {
    const x = Math.floor(this.minX - 3);
    const w = Math.ceil(this.maxX + 3) - x;
    const y = Math.floor(Math.min(-100, this.minY - 2));
    const h = 6 - y;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" ` +
      `data-height-m="${heightM}" fill="none"><defs><filter id="soft" x="-20%" y="-20%" ` +
      `width="140%" height="140%"><feGaussianBlur stdDeviation="1.3"/></filter></defs>` +
      `${this.parts.join('')}</svg>`
    );
  }
}

interface Clump {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** The soft shadow at the foot, to the right (the light is upper left). */
function footShadow(s: Svg, width: number): void {
  s.ellipse(width * 0.35, 1, width * 0.75, 5, '#77716a', ' fill-opacity="0.25" data-role="shadow"');
}

/** A tapered limb from a to b, `w0` wide at a, `w1` at b. */
function limb(
  s: Svg,
  a: [number, number],
  b: [number, number],
  w0: number,
  w1: number,
  fill: string,
) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  s.poly(
    [
      [a[0] + nx * w0, a[1] + ny * w0],
      [b[0] + nx * w1, b[1] + ny * w1],
      [b[0] - nx * w1, b[1] - ny * w1],
      [a[0] - nx * w0, a[1] - ny * w0],
    ],
    fill,
  );
}

/** A trunk from the foot to `top`, bending once, with its lit and shaded sides. */
function trunk(s: Svg, r: Rng, top: [number, number], w: number, bark: Bark, roots = true): void {
  const mid: [number, number] = [top[0] * 0.4 + (r() - 0.5) * w, top[1] * 0.5];
  limb(s, [0, 0], mid, w, w * 0.8, bark[0]);
  limb(s, mid, top, w * 0.8, w * 0.55, bark[0]);
  // Lit left side, shaded right side: narrow strips along the trunk.
  limb(s, [-w * 0.55, -1], [mid[0] - w * 0.45, mid[1]], w * 0.3, w * 0.22, bark[1]);
  limb(s, [mid[0] - w * 0.4, mid[1]], [top[0] - w * 0.3, top[1]], w * 0.22, w * 0.14, bark[1]);
  limb(s, [w * 0.6, -1], [mid[0] + w * 0.5, mid[1]], w * 0.3, w * 0.24, bark[2]);
  limb(s, [mid[0] + w * 0.45, mid[1]], [top[0] + w * 0.32, top[1]], w * 0.24, w * 0.16, bark[2]);
  if (roots) {
    s.poly(
      [
        [-w * 1.9, 0.5],
        [-w * 0.6, -w * 1.6],
        [-w * 0.2, 0.5],
      ],
      bark[0],
    );
    s.poly(
      [
        [w * 2.0, 0.5],
        [w * 0.6, -w * 1.5],
        [w * 0.2, 0.5],
      ],
      bark[2],
    );
  }
}

/** Clumps filling an ellipse of crown, bumpier at its rim. */
function clumpsIn(
  r: Rng,
  cx: number,
  cy: number,
  w: number,
  h: number,
  n: number,
  size: number,
  flat = 1,
): Clump[] {
  const out: Clump[] = [];
  // A core first, so the mass is never holed.
  out.push({ x: cx, y: cy, rx: w * 0.75, ry: h * 0.75 });
  // A row of clumps all along the top, so its rim is one bumpy line, never a lone knob.
  const ring = Math.max(5, Math.round(n / 3));
  for (let k = 0; k < ring; k++) {
    const a = Math.PI * (1.1 + (0.8 * (k + 0.3 + 0.4 * r())) / ring);
    const R = Math.hypot(w * Math.cos(a), h * Math.sin(a));
    const rad = Math.min(size * (0.75 + 0.25 * r()), R * 0.3);
    const k2 = (R - rad * Math.hypot(Math.cos(a), Math.sin(a) * flat)) / R;
    out.push({
      x: cx + Math.cos(a) * w * k2 * 0.96,
      y: cy + Math.sin(a) * h * k2 * 0.96,
      rx: rad,
      ry: rad * flat,
    });
  }
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // The crown's radius that way, and the clump's size along it.
    const R = Math.hypot(w * ca, h * sa);
    const along = Math.hypot(ca, sa * flat);
    let d = Math.sqrt(0.25 + 0.75 * r());
    const rad = Math.min(size * (0.65 + 0.5 * r()) * (1.15 - 0.4 * d), R * 0.32);
    // Inside the crown's outline, and touching the core: no clump stands off as a knob.
    const reach = Math.max(0, R - rad * along);
    d = Math.min(d, (0.72 * R + rad * along * 0.9) / Math.max(1, reach));
    d = Math.min(d, 1);
    out.push({
      x: cx + ca * (reach / R) * w * d,
      y: cy + sa * (reach / R) * h * d,
      rx: rad,
      ry: rad * flat,
    });
  }
  return out;
}

/**
 * The crown: every clump in shade, then in leaf a little up and left, then the lit ones once
 * more in light; branches between them; leaf strokes along the lower rims.
 */
function crown(
  s: Svg,
  r: Rng,
  clumps: Clump[],
  g: Greens,
  cx: number,
  cy: number,
  w: number,
  h: number,
  branches: [number, number][][] = [],
  barkShade = '#5d4a40',
): void {
  for (const c of clumps) s.ellipse(c.x, c.y, c.rx, c.ry, g[0]);
  for (const c of clumps)
    s.ellipse(c.x - c.rx * 0.13, c.y - c.ry * 0.14, c.rx * 0.85, c.ry * 0.85, g[1]);
  for (const b of branches) s.line(b, barkShade, 1.2);
  // Some leaves in front of the branches again.
  clumps.forEach((c, i) => {
    if (i > 0 && r() < 0.55)
      s.ellipse(c.x - c.rx * 0.13, c.y - c.ry * 0.14, c.rx * 0.6, c.ry * 0.6, g[1]);
  });
  // The light, soft-edged: a wash, not shapes of its own for the pencil to ring.
  s.parts.push('<g filter="url(#soft)">');
  for (const c of clumps) {
    const lit = -(c.x - cx) / w - (c.y - cy) / h;
    if (lit < -0.15) continue;
    const k = Math.min(1, 0.45 + lit * 0.4);
    s.ellipse(c.x - c.rx * 0.3, c.y - c.ry * 0.32, c.rx * 0.55 * k, c.ry * 0.5 * k, g[2]);
    if (lit > 0.55) s.ellipse(c.x - c.rx * 0.45, c.y - c.ry * 0.46, c.rx * 0.28, c.ry * 0.22, g[3]);
  }
  s.parts.push('</g>');
  // Leaf strokes: a few shallow cups under the clumps, in the shade's colour.
  for (const c of clumps.slice(1)) {
    if (r() < 0.7) continue;
    const x = c.x + (r() - 0.3) * c.rx * 0.6;
    const y = c.y + c.ry * (0.25 + 0.3 * r());
    const u = c.rx * 0.35;
    s.line(
      [
        [x - u, y - u * 0.2],
        [x - u * 0.3, y + u * 0.1],
        [x + u * 0.4, y + u * 0.05],
        [x + u, y - u * 0.25],
      ],
      g[0],
      0.8,
    );
  }
}

/** Branches from the top of the trunk up into the crown. */
function forks(
  r: Rng,
  from: [number, number],
  cx: number,
  cy: number,
  w: number,
  h: number,
  n: number,
) {
  const out: [number, number][][] = [];
  for (let i = 0; i < n; i++) {
    const side = (i / Math.max(1, n - 1)) * 2 - 1;
    const tx = cx + side * w * (0.3 + 0.25 * r());
    const ty = cy + h * (0.15 - 0.3 * r());
    const mx = (from[0] + tx) / 2 + (r() - 0.5) * 4;
    const my = (from[1] + ty) / 2 + 3;
    out.push([from, [mx, my], [tx, ty]]);
  }
  return out;
}

function broadleaf(seed: number, shape: 'round' | 'tall' | 'spread' | 'young', g: Greens): string {
  const r = rng(seed);
  const s = new Svg();
  const bark = BARKS[Math.floor(r() * BARKS.length)];
  const lean = (r() - 0.5) * 10;
  const [w, h, cy, n, size, tw, heightM] =
    shape === 'round'
      ? [30 + 8 * r(), 28 + 5 * r(), -64, 16, 12, 4.2, 8 + 3 * r()]
      : shape === 'tall'
        ? [18 + 5 * r(), 38 + 5 * r(), -58, 16, 9, 3.4, 11 + 4 * r()]
        : shape === 'spread'
          ? [46 + 10 * r(), 24 + 4 * r(), -70, 22, 13, 5.5, 10 + 3 * r()]
          : [17 + 6 * r(), 22 + 6 * r(), -70, 9, 8, 2.2, 5 + 2 * r()];
  const cx = lean;
  footShadow(s, w);
  const top: [number, number] = [cx * 0.8, cy + h * 0.25];
  trunk(s, r, top, tw, bark, shape !== 'young');
  if (shape === 'spread') {
    // A forked trunk: two low limbs reaching out under the crown.
    limb(
      s,
      [top[0] * 0.6, cy + h * 0.75],
      [cx - w * 0.45, cy + h * 0.1],
      tw * 0.7,
      tw * 0.35,
      bark[0],
    );
    limb(
      s,
      [top[0] * 0.6, cy + h * 0.7],
      [cx + w * 0.5, cy + h * 0.2],
      tw * 0.7,
      tw * 0.35,
      bark[2],
    );
  }
  const clumps = clumpsIn(r, cx, cy, w, h, n, size, shape === 'spread' ? 0.8 : 1);
  crown(
    s,
    r,
    clumps,
    g,
    cx,
    cy,
    w,
    h,
    forks(r, top, cx, cy, w, h, shape === 'young' ? 2 : 3),
    bark[2],
  );
  return s.text(Math.round(heightM));
}

function spruce(seed: number, g: Greens): string {
  const r = rng(seed);
  const s = new Svg();
  const w = 20 + 6 * r();
  footShadow(s, w * 0.8);
  limb(s, [0, 0], [0, -20], 2.4, 2, '#5a4434');
  const tiers = 7 + Math.floor(r() * 3);
  const bottom = -10 - 4 * r();
  const step = (bottom + 100) / (tiers + 0.6);
  for (let t = 0; t < tiers; t++) {
    const yb = bottom - t * step;
    const ww = w * (1 - t / (tiers + 0.4)) * (0.9 + 0.2 * r());
    const apex = yb - step * 1.9;
    const droop = step * 0.35;
    const jag: [number, number][] = [];
    const teeth = 5 + Math.floor(ww / 5);
    for (let i = 0; i <= teeth; i++) {
      const x = -ww + (2 * ww * i) / teeth;
      jag.push([x, yb + (i % 2 ? -step * 0.25 : droop * (1 - Math.abs(x / ww) * 0.4))]);
    }
    s.poly([[0, apex], ...jag], g[1]);
    // The shaded right half and a lit left rim.
    const right = jag.filter(([x]) => x > ww * 0.05);
    s.poly([[0, apex], [ww * 0.05, yb - step * 0.1], ...right], g[0]);
    s.poly(
      [
        [0, apex],
        [-ww, yb + droop * 0.6],
        [-ww * 0.62, yb - step * 0.15],
      ],
      g[2],
    );
  }
  return s.text(Math.round(13 + 6 * r()));
}

function scotsPine(seed: number, g: Greens, umbrella: boolean): string {
  const r = rng(seed);
  const s = new Svg();
  const lean = (r() - 0.5) * (umbrella ? 22 : 12);
  const cy = umbrella ? -84 : -82;
  // (a Scots pine's crown is broad and flat-topped, in pads on long side boughs: a narrow
  // ball on its tall bare trunk read as a lollipop)
  const w = umbrella ? 40 + 8 * r() : 26 + 7 * r();
  const h = umbrella ? 12 + 3 * r() : 11 + 3 * r();
  footShadow(s, w * 0.7);
  const top: [number, number] = [lean, cy + h * 0.4];
  trunk(s, r, top, umbrella ? 3.4 : 2.8, PINE_BARK, false);
  const branches: [number, number][][] = [];
  // The pads: one on the top, the others lower down on boughs to either side.
  const pads: { x: number; y: number; w: number; h: number }[] = [{ x: lean, y: cy, w, h }];
  if (umbrella) {
    limb(s, [lean * 0.7, cy + 22], [lean - w * 0.45, cy + h * 0.2], 2.2, 1.2, PINE_BARK[0]);
    limb(s, [lean * 0.8, cy + 18], [lean + w * 0.5, cy + h * 0.3], 2.2, 1.2, PINE_BARK[2]);
  } else {
    const sides = 2 + Math.floor(r() * 2);
    const first = r() < 0.5 ? -1 : 1;
    for (let i = 0; i < sides; i++) {
      const side = i % 2 ? -first : first;
      const y = cy + 9 + i * 7 + 3 * r();
      const x0 = (lean * -y) / 100;
      const reach = w * (0.75 + 0.3 * r()) * (1 - i * 0.12);
      const pad = { x: x0 + side * reach, y: y - 5, w: w * (0.42 - i * 0.05), h: h * 0.6 };
      // The bough, rising to its pad, thicker where it leaves the trunk.
      limb(s, [x0, y + 3], [pad.x - side * pad.w * 0.3, pad.y + 1], 1.5, 0.7, PINE_BARK[2]);
      pads.push(pad);
    }
    // A dead stub or two lower down, as old pines keep.
    for (let i = 0; i < 2; i++) {
      const y = -42 - i * 9 - 4 * r();
      const side = i % 2 ? 1 : -1;
      const x0 = (lean * -y) / 100;
      limb(s, [x0, y], [x0 + side * (5 + 4 * r()), y - 4], 0.9, 0.4, PINE_BARK[2]);
    }
  }
  // Clumps in flat layers, the tufts of a pine.
  const clumps: Clump[] = [];
  pads.forEach((p, k) =>
    clumps.push(
      ...clumpsIn(r, p.x, p.y, p.w, p.h, umbrella ? 16 : k === 0 ? 9 : 5, umbrella ? 10 : 7, 0.55),
    ),
  );
  crown(s, r, clumps, g, lean, cy, w, h, branches, PINE_BARK[2]);
  return s.text(Math.round(umbrella ? 10 + 4 * r() : 15 + 5 * r()));
}

function birch(seed: number, g: Greens): string {
  const r = rng(seed);
  const s = new Svg();
  const stems = 1 + Math.floor(r() * 3);
  const w = 16 + 6 * r();
  footShadow(s, w * 0.8);
  const tops: [number, number][] = [];
  for (let i = 0; i < stems; i++) {
    const x0 = (i - (stems - 1) / 2) * 2.5;
    const top: [number, number] = [x0 * 2 + (r() - 0.5) * 8, -70 - 12 * r()];
    tops.push(top);
    limb(s, [x0, 0], top, 2, 0.9, BIRCH_BARK[0]);
    limb(s, [x0 + 1.2, 0], [top[0] + 0.5, top[1]], 0.7, 0.3, BIRCH_BARK[2]);
    // The bark: fine dark lenticels across the white, of all lengths, some broken; here
    // and there a dark eye where a branch fell; the foot rough and black.
    const at = (y: number) => {
      const t = y / top[1];
      return { x: x0 + (top[0] - x0) * t, ww: 2 * (1 - t * 0.55) };
    };
    for (let y = -6; y > top[1] + 6; y -= 2.2 + 3 * r()) {
      const { x, ww } = at(y);
      const len = ww * (0.6 + 0.9 * r());
      const from = x - ww + r() * (2 * ww - len);
      const th = 0.14 + 0.16 * r();
      s.poly(
        [
          [from, y],
          [from + len * 0.5, y - th],
          [from + len, y + 0.05],
          [from + len * 0.5, y + th * 0.6],
        ],
        '#3a3430',
      );
    }
    for (let y = -22 - 10 * r(); y > top[1] + 14; y -= 14 + 12 * r()) {
      const { x, ww } = at(y);
      const side = r() < 0.5 ? -1 : 1;
      const ex = x + side * ww * 0.35;
      s.poly(
        [
          [ex - ww * 0.75, y + 1.6],
          [ex, y - 0.4],
          [ex + ww * 0.75, y + 1.6],
          [ex, y + 0.5],
        ],
        '#2e2a27',
      );
    }
    {
      const { x, ww } = at(-1);
      s.poly(
        [
          [x - ww * 1.05, 0],
          [x - ww * 1.0, -2 - 1.5 * r()],
          [x - ww * 0.2, -1.2 - 1.5 * r()],
          [x + ww * 0.5, -2.5 - 1.5 * r()],
          [x + ww * 1.0, -1.5 - r()],
          [x + ww * 1.05, 0],
        ],
        '#3d3631',
      );
    }
  }
  const cx = tops.reduce((a, t) => a + t[0], 0) / tops.length;
  // (a birch's crown is long and light, its outer twigs hanging: a ball on top of the white
  // stems read as a lollipop)
  const clumps = clumpsIn(r, cx, -62, w, 33, 24, 6);
  // An airy crown: half of the core is left out so the trunk shows through.
  clumps[0] = { x: cx, y: -72, rx: w * 0.5, ry: 17 };
  // Hanging sprays down either side, smaller as they fall.
  for (const side of [-1, 1])
    for (let k = 0; k < 2; k++)
      clumps.push({
        x: cx + side * w * (0.78 - k * 0.1) + (r() - 0.5) * 2,
        y: -50 + k * 6 + 2 * r(),
        rx: 6 - k,
        ry: (6 - k) * 1.3,
      });
  const branches = tops.map(
    (t) => [[t[0], t[1] + 25], t, [t[0] + (r() - 0.5) * 10, t[1] - 12]] as [number, number][],
  );
  crown(s, r, clumps, g, cx, -62, w, 33, branches, '#6b625a');
  // Hanging twigs.
  for (let i = 0; i < 6; i++) {
    const x = cx + (r() - 0.5) * w * 1.6;
    const y = -60 + (r() - 0.5) * 30;
    s.line(
      [
        [x, y],
        [x + 1.5, y + 7 + 6 * r()],
      ],
      g[4],
      0.8,
    );
  }
  return s.text(Math.round(11 + 5 * r()));
}

/** A Lombardy poplar: a spindle of clumps, widest low, drawn to a point at the top. */
function poplar(seed: number, g: Greens): string {
  const r = rng(seed);
  const s = new Svg();
  const w = 10 + 4 * r();
  const bottom = -20;
  const tip = -100;
  footShadow(s, w);
  trunk(s, r, [0, -30], 2.6, BARKS[1], false);
  // The half-width at a share t of the way up: rounded at the foot of the crown, widest a
  // quarter of the way up, then narrowing steadily to the tip.
  const half = (t: number) => w * Math.pow(1 - t * 0.97, 0.75) * Math.min(1, 0.55 + t * 2.2);
  // One spindle of clumps up the middle, overlapping (each a little taller than wide), with
  // a few on the flanks: the outline narrows clump by clump, never to a lone knob.
  const clumps: Clump[] = [{ x: 0, y: bottom - 22, rx: w * 0.7, ry: 22 }];
  const steps = 13;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = bottom + (tip - bottom) * t * 0.96;
    const hw = half(t);
    if (hw < 2.2) break;
    clumps.push({ x: (r() - 0.5) * hw * 0.15, y, rx: hw * 0.9, ry: hw * 1.25 });
    for (const side of [-1, 1]) {
      if (hw < 4 || r() < 0.4) continue;
      const rad = hw * (0.4 + 0.15 * r());
      clumps.push({ x: side * (hw - rad), y: y + (r() - 0.5) * 4, rx: rad, ry: rad * 1.15 });
    }
  }
  crown(s, r, clumps, g, 0, (bottom + tip) / 2, w, (bottom - tip) / 2, [], BARKS[1][2]);
  return s.text(Math.round(17 + 6 * r()));
}

function fruitTree(seed: number, g: Greens, blossom: boolean): string {
  const r = rng(seed);
  const s = new Svg();
  const w = 30 + 8 * r();
  const h = 22 + 5 * r();
  const cy = -60;
  footShadow(s, w);
  const bark = BARKS[3];
  const top: [number, number] = [(r() - 0.5) * 6, -38];
  trunk(s, r, top, 4, bark, false);
  limb(s, top, [-w * 0.5, cy + 4], 2.4, 1.2, bark[0]);
  limb(s, top, [w * 0.55, cy + 6], 2.4, 1.2, bark[2]);
  const clumps = clumpsIn(r, 0, cy, w, h, 15, 10, 0.85);
  crown(s, r, clumps, g, 0, cy, w, h, forks(r, top, 0, cy, w, h, 3), bark[2]);
  // Even seeds: red apples or pink blossom; odd ones: yellow fruit or white blossom.
  const even = seed % 2 === 0;
  const dot = blossom ? (even ? '#f1cbd6' : '#f6e7ec') : even ? '#c8503c' : '#e0b040';
  for (let i = 0; i < (blossom ? 40 : 22); i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.9;
    const rr = blossom ? 1.7 + 1.2 * r() : 1.5 + 0.6 * r();
    s.ellipse(0 + Math.cos(a) * w * d, cy + Math.sin(a) * h * d, rr, rr, dot);
  }
  // Fallen fruit or petals in the grass.
  for (let i = 0; i < 4; i++) s.ellipse((r() - 0.3) * w, 0.5, 1.4, 0.8, dot);
  return s.text(Math.round(5 + 2 * r()));
}

/**
 * A weeping willow: a dome of clumps over one curtain of hanging leaves, its hem cut in
 * points, the light and the strands in it soft (washes, not lines for the pencil to ring).
 */
function willow(seed: number, g: Greens): string {
  const r = rng(seed);
  const s = new Svg();
  const w = 36 + 8 * r();
  footShadow(s, w);
  const top: [number, number] = [(r() - 0.5) * 10, -52];
  const cx = top[0];
  trunk(s, r, top, 5, BARKS[1]);
  // The curtain: hanging strands that leave the dome under its rim and fall outward
  // like a fountain, longer in the middle and shorter at the sides, so the outline is a
  // frayed bell, not a box. Behind them a shade core, kept inside, fills the gaps.
  const bell = (t: number, y: number): number => {
    // Half-width of the curtain at height y, for the side t (-1 left, 1 right).
    const f = Math.min(1, Math.max(0, (y + 66) / 50));
    return cx + t * w * (0.74 + 0.22 * Math.sqrt(f));
  };
  const core: [number, number][] = [];
  for (let k = 0; k <= 8; k++) core.push([bell(-0.66, -60 + 4 * k), -60 + 4 * k]);
  for (let k = 8; k >= 0; k--) {
    const t = k / 8;
    const edge = Math.abs(t - 0.5) * 2;
    core.push([cx - w * 0.74 + w * 1.48 * t, -26 - 8 * edge * edge - 4 * r()]);
  }
  for (let k = 8; k >= 0; k--) core.push([bell(0.66, -60 + 4 * k), -60 + 4 * k]);
  s.poly(core, g[0]);
  const count = 24 + Math.floor(r() * 6);
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.2 + 0.6 * r()) / count;
      const side = 2 * t - 1;
      const edge = Math.abs(side);
      // Its root under the dome, higher in the middle.
      const top = -70 + 10 * edge * edge + 4 * r();
      const bottom = -12 - 16 * edge * edge - 10 * r() - (layer ? 3 : 0);
      const x0 = cx + side * w * (0.7 - 0.12 * edge * edge);
      const x1 = cx + side * w * (0.94 + 0.08 * r()) + (r() - 0.5) * 3;
      const xm = (x0 + x1) / 2 + side * w * 0.06;
      const ym = (top + bottom) / 2;
      const half = (layer ? 2.2 : 3) + 1.6 * r();
      // Light from the left: lit strands more often there, but mixed all across.
      const litChance = layer ? 0.8 - 0.6 * t : 0.35 - 0.3 * t;
      const fill = r() < litChance ? (layer && r() < 0.3 ? g[2] : g[1]) : g[0];
      s.poly(
        [
          [x0 - half, top],
          [x0 + half, top],
          [xm + half * 0.8, ym],
          [x1 + 0.6, bottom - 3],
          [x1, bottom],
          [x1 - 0.6, bottom - 3],
          [xm - half * 0.8, ym],
        ],
        fill,
      );
    }
  }
  const clumps = clumpsIn(r, cx, -74, w * 0.78, 18, 12, 11, 0.85);
  crown(s, r, clumps, g, cx, -70, w, 26, [], BARKS[1][2]);
  // A few thin soft streaks of light down the lit strands.
  s.parts.push('<g filter="url(#soft)">');
  for (let i = 0; i < 8; i++) {
    const x = cx - w * 0.8 + w * 1.1 * ((i + r()) / 8);
    const y0 = -56 + 8 * r();
    const len = Math.min(14 + 16 * r(), -24 - y0);
    s.ellipse(x, y0 + len / 2, 0.8 + 0.4 * r(), len / 2, g[2]);
  }
  s.parts.push('</g>');
  return s.text(Math.round(9 + 3 * r()));
}

export interface TreeArt {
  key: string;
  svg: string;
}

const FAMILIES: Record<string, string[]> = {};

/**
 * The drawings of each family by name, known without drawing them (the course is laid out in
 * a worker, where the trees are never drawn): the same names `summerArt` gives.
 */
const range = (stem: string, n: number) => Array.from({ length: n }, (_, i) => `${stem}${i}`);
const KNOWN_FAMILIES: Record<string, string[]> = {
  leaf: [...range('t-round', 5), ...range('t-tall', 5), ...range('t-young', 3), 't-copper'],
  spread: [...range('t-spread', 5), 't-turning'],
  conifer: [...range('t-spruce', 4), ...range('t-scots', 3)],
  pines: range('t-scots', 3),
  umbrella: range('t-stone', 3),
  birch: range('t-birch', 4),
  poplar: range('t-poplar', 3),
  fruit: range('t-fruit', 4),
  willow: range('t-willow', 3),
};

function add(family: string, key: string, svg: string, out: TreeArt[]): void {
  (FAMILIES[family] ??= []).push(key);
  out.push({ key, svg });
}

function toHsl(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function toHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const x = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${x(f(0))}${x(f(8))}${x(f(4))}`;
}

/** The hues a broadleaf turns to in autumn, degrees: gold, orange, red-brown. */
const AUTUMN_HUES = [46, 30, 14];

/**
 * A tree's colours in `season`: in spring the greens freshen (as the land's), in autumn each
 * broadleaf turns as a whole, by `turn`, to gold, orange or rust, or stays a warmed green;
 * an evergreen keeps its needles. Bark, fruit and blossom keep their colours.
 */
function seasonal(svg: string, season: Season, turn: number, evergreen: boolean): string {
  if (season === 'summer' || evergreen) return svg;
  return svg.replace(/#[0-9a-f]{6}\b/gi, (c) => {
    if (season === 'spring') return seasonColour(c.toLowerCase(), 'spring');
    const [h, sat, l] = toHsl(c);
    if (h < 55 || h > 175 || sat < 0.1) return c;
    if (turn % 6 === 5) return seasonColour(c.toLowerCase(), 'autumn', 2);
    // A grey-green would turn a muddy pink toward red: it goes gold.
    const hue = sat < 0.3 ? 40 : AUTUMN_HUES[(turn % 6) % 3];
    const vivid = Math.min(1, Math.max(sat * 1.2 + 0.12, 0.42));
    return toHex(h + (hue - h) * 0.85, vivid, Math.min(0.85, l + 0.04));
  });
}

/** Every variant, once per season (the same each time: the seeds are fixed). */
export function treeArt(season: Season = 'summer'): TreeArt[] {
  const all = summerArt(season);
  return all.map((t, i) => ({
    key: t.key,
    svg: seasonal(
      t.svg,
      season,
      i * 7 + (i >> 2),
      EVERGREEN.some((f) => FAMILIES[f]?.includes(t.key)),
    ),
  }));
}

const EVERGREEN = ['conifer', 'umbrella'];

function summerArt(season: Season): TreeArt[] {
  const out: TreeArt[] = [];
  for (const k in FAMILIES) delete FAMILIES[k];
  const leafGreens: (keyof typeof GREENS)[] = [
    'fresh',
    'deep',
    'olive',
    'teal',
    'lime',
    'fresh',
    'deep',
    'silver',
  ];
  let n = 0;
  for (const shape of ['round', 'tall', 'spread', 'young'] as const)
    for (let i = 0; i < (shape === 'young' ? 3 : 5); i++) {
      const g = GREENS[leafGreens[(n * 3 + i) % leafGreens.length]];
      add(
        shape === 'spread' ? 'spread' : 'leaf',
        `t-${shape}${i}`,
        broadleaf(100 + n * 17, shape, g),
        out,
      );
      n++;
    }
  // A few with the colour of their own: a copper beech, one turning early.
  add('leaf', 't-copper', broadleaf(909, 'round', GREENS['copper']), out);
  add(
    'spread',
    't-turning',
    broadleaf(913, 'spread', GREENS[season === 'spring' ? 'fresh' : 'turning']),
    out,
  );
  for (let i = 0; i < 4; i++)
    add('conifer', `t-spruce${i}`, spruce(300 + i * 7, GREENS['spruce']), out);
  for (let i = 0; i < 3; i++) {
    const svg = scotsPine(400 + i * 11, GREENS['pine'], false);
    add('conifer', `t-scots${i}`, svg, out);
    (FAMILIES['pines'] ??= []).push(`t-scots${i}`);
  }
  for (let i = 0; i < 3; i++)
    add('umbrella', `t-stone${i}`, scotsPine(450 + i * 13, GREENS['pine'], true), out);
  for (let i = 0; i < 4; i++)
    add('birch', `t-birch${i}`, birch(500 + i * 5, GREENS[i % 2 ? 'birch' : 'lime']), out);
  for (let i = 0; i < 3; i++)
    add('poplar', `t-poplar${i}`, poplar(600 + i * 9, GREENS[i % 2 ? 'deep' : 'fresh']), out);
  for (let i = 0; i < 4; i++)
    add(
      'fruit',
      `t-fruit${i}`,
      fruitTree(
        700 + i * 3,
        GREENS['fresh'],
        season === 'spring' || (season === 'summer' && i >= 2),
      ),
      out,
    );
  for (let i = 0; i < 3; i++)
    add('willow', `t-willow${i}`, willow(800 + i * 7, GREENS['willow']), out);
  return out;
}

/** Where a tree grows, as far as its kind of drawing goes. */
export type Climate = 'south' | 'north' | 'mid';

/**
 * What stands in for each hand-drawn tree: [families of drawn variants, share kept for the
 * file itself]. The owl oak gives way to spreading trees all but one time in ten; the south
 * grows stone pines, the north birches and spruces.
 */
const STANDS_IN: Record<Climate, Record<string, [string[], number]>> = {
  mid: {
    tree: [['leaf', 'leaf', 'spread'], 0.08],
    oak: [['spread', 'leaf'], 0.025],
    apple: [['fruit'], 0.35],
    cherry: [['fruit', 'leaf'], 0.4],
    birch: [['birch'], 0.3],
    poplar: [['poplar'], 0.35],
    pine: [['conifer'], 0.3],
    willow: [['willow'], 0.4],
    acacia: [['umbrella'], 0.5],
  },
  south: {
    tree: [['leaf', 'umbrella'], 0.1],
    oak: [['spread', 'umbrella'], 0.025],
    apple: [['fruit'], 0.35],
    cherry: [['fruit'], 0.4],
    birch: [['poplar', 'leaf'], 0.2],
    poplar: [['poplar'], 0.35],
    pine: [['umbrella', 'umbrella', 'pines'], 0.25],
    willow: [['willow'], 0.4],
    acacia: [['umbrella'], 0.5],
  },
  north: {
    tree: [['leaf', 'birch', 'conifer'], 0.08],
    oak: [['spread', 'leaf'], 0.025],
    apple: [['fruit'], 0.35],
    cherry: [['fruit', 'birch'], 0.4],
    birch: [['birch'], 0.3],
    poplar: [['poplar', 'birch'], 0.35],
    pine: [['conifer'], 0.3],
    willow: [['willow', 'birch'], 0.4],
    acacia: [['umbrella'], 0.5],
  },
};

/** Drawings that may be turned to face a sun on the right (no lettering, nothing handed). */
export const MIRRORED = new Set([
  'tree',
  'oak',
  'apple',
  'cherry',
  'birch',
  'poplar',
  'pine',
  'willow',
  'acacia',
  'cypress',
  'palm',
  'bush',
  'rock',
  'flowers',
]);

export function isTreeVariant(key: string): boolean {
  return key.startsWith('t-');
}

/** The drawing to use for a `kind` placed at (d, lateral), among those on the sheet. */
export function treeFor(
  kind: string,
  d: number,
  lateral: number,
  has: (k: string) => boolean,
  climate: Climate = 'mid',
): string {
  const rule = STANDS_IN[climate][kind];
  if (!rule) return kind;
  const a = Math.round(d * 7.3);
  const b = Math.round(lateral * 13.1);
  if (hash2(a, b) < rule[1] && has(kind)) return kind;
  const keys = rule[0].flatMap((f) => KNOWN_FAMILIES[f] ?? FAMILIES[f] ?? []).filter(has);
  if (!keys.length) return kind;
  return keys[Math.floor(hash2(b + 17, a - 5) * keys.length)];
}
