/**
 * The great landmark of each country, standing on the horizon: a windmill over the polder,
 * a horn of rock over the Alps, a lighthouse on the Riviera, pyramids over the dunes. They
 * are painted into the panorama when it is baked (once per country and light), behind the
 * nearer ranges that hide their feet, and hazy like the far hills: they cost no frame
 * anything. Each is drawn from a few filled shapes inked along their edges, the side away
 * from the light in a darker wash, as the rest of the panorama.
 */
import { Ctx, hash, mix } from './sketch-ink';
import type { Look } from './sketch-looks';

export type Landmark =
  | 'windmill'
  | 'horn'
  | 'icehorn'
  | 'lighthouse'
  | 'castle'
  | 'waterfall'
  | 'towers'
  | 'arch'
  | 'temple'
  | 'iceberg'
  | 'skycastle'
  | 'wreck'
  | 'belfry'
  | 'headframe'
  | 'campanile'
  | 'ruin'
  | 'pagoda'
  | 'massif'
  | 'pyramids'
  | 'cone'
  | 'earth';

/** Landmarks that are one of a kind: no smaller second one half a turn away. */
const UNIQUE: ReadonlySet<Landmark> = new Set(['earth', 'skycastle']);

/** Where the landmark stands in the panorama, and its smaller twin, as shares of its width. */
export const LANDMARK_AT = 0.3;
const TWIN_AT = 0.8;
const TWIN_SCALE = 0.58;
/** The top of the landmark, as a share of the panorama's height from its top. */
const TOP = 0.05;

/** The colours a landmark is painted in: its own, hazed like the far hills. */
interface Paint {
  look: Look;
  ink: string;
  /** A colour as far away as the landmark stands: washed toward the haze. */
  far(c: string): string;
}

/**
 * Paints `look.landmark` (if any) into a panorama `width` × `height` px, its foot at
 * `footAt(x)` (just under the crest of the range in front of it, which hides it).
 */
export function paintLandmarks(
  ctx: Ctx,
  look: Look,
  width: number,
  height: number,
  footAt: (x: number) => number,
): void {
  const kind = look.landmark;
  if (!kind) return;
  const haze = look.haze;
  const paint: Paint = {
    look,
    ink: mix(look.hills.far, '#2c3242', 0.55),
    far: (c) => mix(c, haze, 0.3),
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const one = (share: number, scale: number) => {
    const x = width * share;
    const foot = footAt(x);
    const u = Math.max(8, (foot - height * TOP) * scale);
    DRAW[kind](ctx, x, foot - u * (LIFT[kind] ?? 0), u * (SIZE[kind] ?? 1), paint);
  };
  one(LANDMARK_AT, 1);
  if (!UNIQUE.has(kind)) one(TWIN_AT, TWIN_SCALE);
  ctx.restore();
}

/**
 * How tall a landmark is drawn against the room it has (what reaches higher than its body,
 * sails or smoke, must stay inside the panorama), and how far it is lifted out of the range
 * in front of it (a wreck that would otherwise sink out of sight), as shares of that room.
 */
const SIZE: Partial<Record<Landmark, number>> = {
  windmill: 0.8,
  skycastle: 0.82,
  cone: 0.74,
  wreck: 0.8,
  castle: 0.85,
  belfry: 0.95,
};
const LIFT: Partial<Record<Landmark, number>> = { wreck: 0.06 };

type Draw = (ctx: Ctx, x: number, y: number, u: number, p: Paint) => void;

/** A closed shape through `pts` (x, y pairs), filled with `fill` and inked when `ink`. */
function shape(ctx: Ctx, pts: number[], fill: string | null, ink: string | null, w = 0.8): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (ink) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = w;
    ctx.stroke();
  }
}

function lines(ctx: Ctx, segs: number[], ink: string, w = 0.6, alpha = 1): void {
  ctx.beginPath();
  for (let i = 0; i < segs.length; i += 4) {
    ctx.moveTo(segs[i], segs[i + 1]);
    ctx.lineTo(segs[i + 2], segs[i + 3]);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = w;
  ctx.globalAlpha = alpha;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string, ink?: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (ink) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
}

/** A mound of land under a building: a hill or a headland. */
function mound(ctx: Ctx, x: number, y: number, w: number, h: number, p: Paint, c?: string): void {
  const fill = p.far(c ?? p.look.hills.mid);
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.bezierCurveTo(x - w * 0.6, y - h * 0.2, x - w * 0.45, y - h, x, y - h);
  ctx.bezierCurveTo(x + w * 0.45, y - h, x + w * 0.6, y - h * 0.2, x + w, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

/** A peak: a lit face and a face in shade, snow above `snow` (share of its height). */
function peak(
  ctx: Ctx,
  x: number,
  y: number,
  u: number,
  p: Paint,
  rock: string,
  snow: number,
  sharp = 1,
): void {
  const top = [x - u * 0.08, y - u];
  const left = [x - u * 0.85 * sharp, y];
  const right = [x + u * 0.8 * sharp, y];
  const ridge = [x + u * 0.12, y - u * 0.55];
  shape(ctx, [...left, ...top, ...ridge, x + u * 0.1, y], p.far(rock), null);
  shape(ctx, [...top, ...right, x + u * 0.1, y, ...ridge], p.far(mix(rock, '#3a4560', 0.3)), null);
  if (snow < 1) {
    // The snow: down from the summit to a ragged line, bluish on the shaded face.
    const sy = y - u * snow;
    const lx = top[0] + (left[0] - top[0]) * (1 - snow) * 1.05;
    const rx = top[0] + (right[0] - top[0]) * (1 - snow) * 0.95;
    const pts = [lx, sy];
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      pts.push(lx + (rx - lx) * t, sy + (k % 2 ? u * 0.07 : -u * 0.02) * (0.6 + hash(k) * 0.8));
    }
    pts.push(rx, sy, ...top);
    shape(ctx, pts, '#f6f8fa', null);
    shape(ctx, [...top, rx, sy, top[0] + u * 0.06, sy + u * 0.05], '#cfd9e6', null);
  }
  shape(ctx, [...left, ...top, ...right], null, p.ink, 0.9);
  lines(ctx, [...top, ...ridge, ...ridge, x + u * 0.1, y], p.ink, 0.6, 0.6);
}

const DRAW: Record<Landmark, Draw> = {
  windmill(ctx, x, y, u, p) {
    const body = p.far('#8a6a52');
    const sh = p.far('#6b5242');
    shape(
      ctx,
      [x - u * 0.15, y, x - u * 0.08, y - u * 0.62, x + u * 0.08, y - u * 0.62, x + u * 0.15, y],
      body,
      p.ink,
    );
    shape(
      ctx,
      [x + u * 0.02, y, x + u * 0.06, y - u * 0.62, x + u * 0.08, y - u * 0.62, x + u * 0.15, y],
      sh,
      null,
    );
    shape(
      ctx,
      [x - u * 0.11, y - u * 0.62, x, y - u * 0.74, x + u * 0.11, y - u * 0.62],
      p.far('#4f5a4a'),
      p.ink,
    );
    lines(ctx, [x - u * 0.2, y - u * 0.3, x + u * 0.2, y - u * 0.3], p.ink, 0.9);
    // Four lattice sails, turned a little.
    const hx = x;
    const hy = y - u * 0.66;
    for (let k = 0; k < 4; k++) {
      const a = 0.45 + (k * Math.PI) / 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const L = u * 0.55;
      const w = u * 0.07;
      const pts = [
        hx + c * u * 0.06 - s * 0,
        hy + s * u * 0.06,
        hx + c * L,
        hy + s * L,
        hx + c * L - s * w,
        hy + s * L + c * w,
        hx + c * u * 0.06 - s * w,
        hy + s * u * 0.06 + c * w,
      ];
      shape(ctx, pts, p.far('#efe6d6'), p.ink, 0.6);
      const cross: number[] = [];
      for (let t = 0.25; t < 1; t += 0.18)
        cross.push(hx + c * L * t, hy + s * L * t, hx + c * L * t - s * w, hy + s * L * t + c * w);
      lines(ctx, cross, p.ink, 0.4, 0.7);
    }
    disc(ctx, hx, hy, u * 0.025, p.ink);
  },
  horn(ctx, x, y, u, p) {
    peak(ctx, x, y, u, p, '#6f6864', 0.72, 0.9);
  },
  icehorn(ctx, x, y, u, p) {
    peak(ctx, x, y, u, p, '#7f9bb4', 0.75, 0.9);
  },
  lighthouse(ctx, x, y, u, p) {
    mound(ctx, x, y, u * 0.55, u * 0.28, p, '#b7b08f');
    const base = y - u * 0.24;
    const top = y - u * 0.86;
    const bw = u * 0.075;
    const tw = u * 0.05;
    const at = (t: number) => [bw + (tw - bw) * t, base + (top - base) * t] as const;
    shape(ctx, [x - bw, base, x - tw, top, x + tw, top, x + bw, base], p.far('#f4efe6'), null);
    for (const [a, b] of [
      [0.15, 0.32],
      [0.5, 0.67],
    ]) {
      const [wa, ya] = at(a);
      const [wb, yb] = at(b);
      shape(ctx, [x - wa, ya, x - wb, yb, x + wb, yb, x + wa, ya], p.far('#d0503f'), null);
    }
    shape(
      ctx,
      [x + bw * 0.2, base, x + tw * 0.2, top, x + tw, top, x + bw, base],
      'rgba(60,70,90,0.18)',
      null,
    );
    shape(ctx, [x - bw, base, x - tw, top, x + tw, top, x + bw, base], null, p.ink);
    shape(
      ctx,
      [
        x - tw * 0.9,
        top,
        x - tw * 0.9,
        top - u * 0.07,
        x + tw * 0.9,
        top - u * 0.07,
        x + tw * 0.9,
        top,
      ],
      p.far('#fff2b0'),
      p.ink,
      0.6,
    );
    shape(
      ctx,
      [x - tw * 1.2, top - u * 0.07, x, top - u * 0.13, x + tw * 1.2, top - u * 0.07],
      p.far('#3f4a5a'),
      p.ink,
      0.6,
    );
    lines(ctx, [x - tw * 1.4, top, x + tw * 1.4, top], p.ink, 0.8);
    // Its beam, faint, out to sea.
    shape(
      ctx,
      [x, top - u * 0.035, x + u * 0.9, top - u * 0.12, x + u * 0.9, top + u * 0.05],
      'rgba(255,244,190,0.28)',
      null,
    );
  },
  castle(ctx, x, y, u, p) {
    mound(ctx, x, y, u * 0.75, u * 0.3, p, '#8f9a80');
    const wall = p.far('#b9b2a2');
    const shade = p.far('#948d80');
    const roof = p.far('#4f5d78');
    const b = y - u * 0.27;
    shape(
      ctx,
      [x - u * 0.42, b, x - u * 0.42, b - u * 0.22, x + u * 0.42, b - u * 0.22, x + u * 0.42, b],
      wall,
      p.ink,
    );
    // Crenellations.
    const cren: number[] = [];
    for (let cx = x - u * 0.4; cx < x + u * 0.4; cx += u * 0.08)
      cren.push(cx, b - u * 0.22, cx, b - u * 0.25);
    lines(ctx, cren, p.ink, u * 0.03);
    shape(
      ctx,
      [
        x - u * 0.14,
        b - u * 0.22,
        x - u * 0.14,
        b - u * 0.62,
        x + u * 0.14,
        b - u * 0.62,
        x + u * 0.14,
        b - u * 0.22,
      ],
      wall,
      p.ink,
    );
    shape(
      ctx,
      [
        x + u * 0.04,
        b - u * 0.22,
        x + u * 0.04,
        b - u * 0.62,
        x + u * 0.14,
        b - u * 0.62,
        x + u * 0.14,
        b - u * 0.22,
      ],
      shade,
      null,
    );
    shape(
      ctx,
      [x - u * 0.17, b - u * 0.62, x, b - u * 0.78, x + u * 0.17, b - u * 0.62],
      roof,
      p.ink,
    );
    for (const [tx, th] of [
      [-0.42, 0.42],
      [0.42, 0.38],
      [-0.26, 0.32],
    ] as const) {
      const cx = x + u * tx;
      const top = b - u * th;
      shape(
        ctx,
        [cx - u * 0.07, b, cx - u * 0.07, top, cx + u * 0.07, top, cx + u * 0.07, b],
        wall,
        p.ink,
      );
      shape(ctx, [cx - u * 0.09, top, cx, top - u * 0.16, cx + u * 0.09, top], roof, p.ink);
    }
    lines(ctx, [x, b - u * 0.78, x, b - u * 0.9], p.ink, 0.6);
    shape(
      ctx,
      [x, b - u * 0.9, x + u * 0.08, b - u * 0.87, x, b - u * 0.84],
      p.far('#d0503f'),
      null,
    );
    const win: number[] = [];
    for (const wy of [0.36, 0.5])
      win.push(x - u * 0.05, b - u * wy, x - u * 0.05, b - u * (wy + 0.05));
    lines(ctx, win, p.ink, 1);
  },
  waterfall(ctx, x, y, u, p) {
    const rock = p.far('#7d8486');
    shape(
      ctx,
      [
        x - u * 0.7,
        y,
        x - u * 0.55,
        y - u * 0.9,
        x - u * 0.1,
        y - u,
        x + u * 0.35,
        y - u * 0.95,
        x + u * 0.6,
        y - u * 0.7,
        x + u * 0.75,
        y,
      ],
      rock,
      p.ink,
    );
    shape(
      ctx,
      [
        x + u * 0.1,
        y - u * 0.97,
        x + u * 0.35,
        y - u * 0.95,
        x + u * 0.6,
        y - u * 0.7,
        x + u * 0.75,
        y,
        x + u * 0.25,
        y,
      ],
      p.far('#61696d'),
      null,
    );
    // The fall: a white ribbon, wider as it drops, a cloud of spray at its foot.
    shape(
      ctx,
      [
        x - u * 0.06,
        y - u * 0.98,
        x + u * 0.04,
        y - u * 0.98,
        x + u * 0.12,
        y - u * 0.1,
        x - u * 0.14,
        y - u * 0.1,
      ],
      '#f4f8fb',
      null,
    );
    lines(
      ctx,
      [
        x - u * 0.02,
        y - u * 0.9,
        x - u * 0.06,
        y - u * 0.2,
        x + u * 0.03,
        y - u * 0.85,
        x + u * 0.05,
        y - u * 0.25,
      ],
      '#9fb9cc',
      0.6,
      0.8,
    );
    for (let k = 0; k < 5; k++)
      disc(
        ctx,
        x - u * 0.2 + k * u * 0.1,
        y - u * 0.1 - hash(k + 3) * u * 0.06,
        u * 0.07,
        'rgba(248,251,253,0.85)',
      );
    shape(
      ctx,
      [
        x - u * 0.7,
        y,
        x - u * 0.55,
        y - u * 0.9,
        x - u * 0.1,
        y - u,
        x + u * 0.35,
        y - u * 0.95,
        x + u * 0.6,
        y - u * 0.7,
        x + u * 0.75,
        y,
      ],
      null,
      p.ink,
    );
    // A cap of snow along the top.
    shape(
      ctx,
      [
        x - u * 0.55,
        y - u * 0.9,
        x - u * 0.1,
        y - u,
        x + u * 0.35,
        y - u * 0.95,
        x + u * 0.3,
        y - u * 0.9,
        x - u * 0.1,
        y - u * 0.94,
        x - u * 0.5,
        y - u * 0.86,
      ],
      '#f6f8fa',
      null,
    );
  },
  towers(ctx, x, y, u, p) {
    mound(ctx, x, y, u * 0.8, u * 0.3, p, '#b9b47a');
    const wall = p.far('#d8c7a0');
    const shade = p.far('#b8a682');
    const b = y - u * 0.26;
    const tall = [0.5, 0.74, 0.62, 0.42, 0.68, 0.55];
    tall.forEach((h, i) => {
      const tx = x + (i - 2.5) * u * 0.12 + (hash(i * 7) - 0.5) * u * 0.04;
      const w = u * 0.045;
      shape(ctx, [tx - w, b, tx - w, b - u * h, tx + w, b - u * h, tx + w, b], wall, null);
      shape(
        ctx,
        [tx + w * 0.2, b, tx + w * 0.2, b - u * h, tx + w, b - u * h, tx + w, b],
        shade,
        null,
      );
      shape(ctx, [tx - w, b, tx - w, b - u * h, tx + w, b - u * h, tx + w, b], null, p.ink, 0.6);
      lines(
        ctx,
        [tx - w * 0.3, b - u * h + u * 0.05, tx - w * 0.3, b - u * h + u * 0.08],
        p.ink,
        0.8,
      );
    });
    // The houses at their feet, red roofs.
    for (let i = 0; i < 7; i++) {
      const hx = x + (i - 3) * u * 0.11;
      const hh = u * (0.07 + hash(i) * 0.05);
      shape(
        ctx,
        [
          hx - u * 0.05,
          b + u * 0.02,
          hx - u * 0.05,
          b - hh,
          hx + u * 0.05,
          b - hh,
          hx + u * 0.05,
          b + u * 0.02,
        ],
        wall,
        p.ink,
        0.5,
      );
      shape(
        ctx,
        [hx - u * 0.06, b - hh, hx, b - hh - u * 0.03, hx + u * 0.06, b - hh],
        p.far('#c4614a'),
        null,
      );
    }
  },
  arch(ctx, x, y, u, p) {
    // A fin of red rock with a window through it: the far hills show through the opening.
    const rock = p.far('#c7805a');
    const outer = [
      x - u * 0.75,
      y,
      x - u * 0.68,
      y - u * 0.8,
      x - u * 0.4,
      y - u * 0.98,
      x + u * 0.35,
      y - u * 0.95,
      x + u * 0.65,
      y - u * 0.78,
      x + u * 0.72,
      y,
    ];
    const fin = new Path2D();
    fin.moveTo(outer[0], outer[1]);
    for (let i = 2; i < outer.length; i += 2) fin.lineTo(outer[i], outer[i + 1]);
    fin.closePath();
    const hole = new Path2D();
    hole.moveTo(x - u * 0.42, y);
    hole.lineTo(x - u * 0.42, y - u * 0.45);
    hole.bezierCurveTo(
      x - u * 0.38,
      y - u * 0.78,
      x + u * 0.36,
      y - u * 0.78,
      x + u * 0.4,
      y - u * 0.45,
    );
    hole.lineTo(x + u * 0.4, y);
    hole.closePath();
    const body = new Path2D();
    body.addPath(fin);
    body.addPath(hole);
    ctx.fillStyle = rock;
    ctx.fill(body, 'evenodd');
    shape(
      ctx,
      [x + u * 0.4, y, x + u * 0.4, y - u * 0.45, x + u * 0.65, y - u * 0.78, x + u * 0.72, y],
      p.far('#a3613f'),
      null,
    );
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 0.9;
    ctx.stroke(fin);
    ctx.stroke(hole);
    const strata: number[] = [];
    for (let k = 1; k < 4; k++)
      strata.push(x - u * 0.7, y - u * (0.2 + k * 0.2), x - u * 0.45, y - u * (0.2 + k * 0.2));
    lines(ctx, strata, p.ink, 0.5, 0.5);
  },
  temple(ctx, x, y, u, p) {
    const stone = p.far('#a8a58a');
    const shade = p.far('#86846e');
    const tiers = 5;
    for (let k = 0; k < tiers; k++) {
      const w = u * (0.62 - k * 0.1);
      const b = y - u * k * 0.15;
      const t = b - u * 0.15;
      shape(ctx, [x - w, b, x - w * 0.95, t, x + w * 0.95, t, x + w, b], stone, null);
      shape(ctx, [x + w * 0.1, b, x + w * 0.1, t, x + w * 0.95, t, x + w, b], shade, null);
      shape(ctx, [x - w, b, x - w * 0.95, t, x + w * 0.95, t, x + w, b], null, p.ink, 0.6);
    }
    // The stair up its face and the shrine on top.
    shape(
      ctx,
      [x - u * 0.06, y, x - u * 0.04, y - u * 0.75, x + u * 0.04, y - u * 0.75, x + u * 0.06, y],
      p.far('#c2bfa2'),
      p.ink,
      0.5,
    );
    const top = y - u * 0.75;
    shape(
      ctx,
      [
        x - u * 0.1,
        top,
        x - u * 0.1,
        top - u * 0.15,
        x + u * 0.1,
        top - u * 0.15,
        x + u * 0.1,
        top,
      ],
      stone,
      p.ink,
    );
    shape(
      ctx,
      [x - u * 0.12, top - u * 0.15, x, top - u * 0.25, x + u * 0.12, top - u * 0.15],
      shade,
      p.ink,
    );
    // The canopy around its foot.
    for (let k = 0; k < 9; k++)
      disc(
        ctx,
        x + (k - 4) * u * 0.17,
        y - u * 0.05 - hash(k * 3) * u * 0.06,
        u * (0.09 + hash(k) * 0.04),
        p.far(mix(p.look.hills.mid, '#2f4a32', 0.3)),
      );
  },
  iceberg(ctx, x, y, u, p) {
    const ice = '#f2f7fa';
    const blue = p.far('#a9c8dc');
    const pts = [
      x - u * 0.9,
      y,
      x - u * 0.78,
      y - u * 0.62,
      x - u * 0.3,
      y - u * 0.7,
      x + u * 0.1,
      y - u * 0.66,
      x + u * 0.55,
      y - u * 0.74,
      x + u * 0.85,
      y - u * 0.5,
      x + u * 0.92,
      y,
    ];
    shape(ctx, pts, ice, null);
    shape(
      ctx,
      [x + u * 0.25, y, x + u * 0.55, y - u * 0.74, x + u * 0.85, y - u * 0.5, x + u * 0.92, y],
      blue,
      null,
    );
    lines(
      ctx,
      [
        x - u * 0.5,
        y - u * 0.5,
        x - u * 0.45,
        y - u * 0.1,
        x - u * 0.1,
        y - u * 0.55,
        x - u * 0.05,
        y - u * 0.2,
      ],
      '#b9d1e1',
      0.6,
      0.8,
    );
    shape(ctx, pts, null, p.ink, 0.9);
    lines(ctx, [x - u, y + 0.5, x + u, y + 0.5], '#6f9fc0', 1);
  },
  skycastle(ctx, x, y, u, p) {
    const cloudBase = y - u * 0.35;
    for (let k = 0; k < 7; k++)
      disc(
        ctx,
        x + (k - 3) * u * 0.17,
        cloudBase + Math.abs(k - 3) * u * 0.03,
        u * (0.16 - Math.abs(k - 3) * 0.015),
        '#ffffff',
        mix('#c8c2e0', '#ffffff', 0.2),
      );
    for (let k = 0; k < 6; k++)
      disc(ctx, x + (k - 2.5) * u * 0.17, cloudBase + u * 0.02, u * 0.13, '#ffffff');
    const wall = '#f6eef8';
    const roof = '#e9a3c0';
    const b = cloudBase - u * 0.08;
    shape(
      ctx,
      [x - u * 0.3, b, x - u * 0.3, b - u * 0.2, x + u * 0.3, b - u * 0.2, x + u * 0.3, b],
      wall,
      p.ink,
      0.6,
    );
    for (const [tx, th, tw] of [
      [-0.3, 0.38, 0.06],
      [0.3, 0.34, 0.06],
      [0, 0.55, 0.09],
      [-0.13, 0.42, 0.05],
      [0.14, 0.4, 0.05],
    ] as const) {
      const cx = x + u * tx;
      const top = b - u * th;
      shape(
        ctx,
        [cx - u * tw, b, cx - u * tw, top, cx + u * tw, top, cx + u * tw, b],
        wall,
        p.ink,
        0.6,
      );
      shape(
        ctx,
        [cx - u * tw * 1.3, top, cx, top - u * 0.2, cx + u * tw * 1.3, top],
        roof,
        p.ink,
        0.6,
      );
    }
  },
  wreck(ctx, x, y, u, p) {
    const hull = p.far('#6b5a4a');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.12);
    shape(
      ctx,
      [
        -u * 0.8,
        -u * 0.05,
        -u * 0.7,
        -u * 0.32,
        u * 0.65,
        -u * 0.32,
        u * 0.85,
        -u * 0.12,
        u * 0.6,
        0,
        -u * 0.6,
        0,
      ],
      hull,
      p.ink,
    );
    const planks: number[] = [];
    for (let k = 1; k < 3; k++) planks.push(-u * 0.68, -u * 0.1 * k, u * 0.7, -u * 0.1 * k);
    lines(ctx, planks, p.ink, 0.5, 0.6);
    lines(
      ctx,
      [
        -u * 0.1,
        -u * 0.32,
        u * 0.05,
        -u * 1.0,
        u * 0.45,
        -u * 0.32,
        u * 0.55,
        -u * 0.7,
        -u * 0.05,
        -u * 0.8,
        u * 0.2,
        -u * 0.78,
      ],
      p.ink,
      1.2,
    );
    shape(
      ctx,
      [u * 0.03, -u * 0.92, u * 0.35, -u * 0.6, u * 0.02, -u * 0.55],
      'rgba(220,214,196,0.55)',
      p.ink,
      0.4,
    );
    ctx.restore();
  },
  belfry(ctx, x, y, u, p) {
    const brick = p.far('#b98a6a');
    const shade = p.far('#9a6f55');
    const roofs = p.far('#8a5040');
    for (let i = 0; i < 8; i++) {
      const hx = x + (i - 3.5) * u * 0.11;
      const hh = u * (0.1 + hash(i * 3) * 0.06);
      shape(
        ctx,
        [hx - u * 0.05, y, hx - u * 0.05, y - hh, hx + u * 0.05, y - hh, hx + u * 0.05, y],
        brick,
        p.ink,
        0.5,
      );
      shape(
        ctx,
        [hx - u * 0.055, y - hh, hx, y - hh - u * 0.06, hx + u * 0.055, y - hh],
        roofs,
        null,
      );
    }
    const w = u * 0.1;
    const b = y - u * 0.08;
    const top = y - u * 0.7;
    shape(ctx, [x - w, b, x - w, top, x + w, top, x + w, b], brick, null);
    shape(ctx, [x + w * 0.2, b, x + w * 0.2, top, x + w, top, x + w, b], shade, null);
    shape(ctx, [x - w, b, x - w, top, x + w, top, x + w, b], null, p.ink);
    disc(ctx, x - w * 0.4, top + u * 0.12, u * 0.04, p.far('#f2ead8'), p.ink);
    lines(
      ctx,
      [
        x - w * 0.6,
        top + u * 0.3,
        x - w * 0.6,
        top + u * 0.4,
        x - w * 0.1,
        top + u * 0.3,
        x - w * 0.1,
        top + u * 0.4,
      ],
      p.ink,
      1,
    );
    // Corner pinnacles and the spire.
    for (const s of [-1, 1])
      shape(
        ctx,
        [x + s * w - u * 0.02, top, x + s * w, top - u * 0.08, x + s * w + u * 0.02, top],
        roofs,
        p.ink,
        0.5,
      );
    shape(ctx, [x - w * 0.8, top, x, top - u * 0.3, x + w * 0.8, top], p.far('#4f5d78'), p.ink);
    lines(ctx, [x, top - u * 0.3, x, top - u * 0.36], p.ink, 0.6);
  },
  headframe(ctx, x, y, u, p) {
    // The slag heap: a dark cone, grass starting up its flank, and the pit's headframe.
    const heap = p.far('#4f4a48');
    shape(
      ctx,
      [x - u * 0.95, y, x - u * 0.35, y - u * 0.62, x - u * 0.2, y - u * 0.62, x + u * 0.25, y],
      heap,
      p.ink,
    );
    shape(
      ctx,
      [x - u * 0.28, y - u * 0.62, x - u * 0.2, y - u * 0.62, x + u * 0.25, y, x - u * 0.1, y],
      p.far('#3c3836'),
      null,
    );
    const fx = x + u * 0.5;
    const top = y - u * 0.8;
    const steel = p.far('#5a5f66');
    lines(
      ctx,
      [
        fx - u * 0.12,
        y,
        fx - u * 0.04,
        top,
        fx + u * 0.12,
        y,
        fx + u * 0.04,
        top,
        fx - u * 0.04,
        top,
        fx + u * 0.04,
        top,
        fx + u * 0.3,
        y,
        fx + u * 0.04,
        top + u * 0.1,
      ],
      steel,
      1.2,
    );
    const brace: number[] = [];
    for (let k = 1; k < 5; k++) {
      const t = k / 5;
      const yy = y + (top - y) * t;
      const wl = u * (0.12 - 0.08 * t);
      brace.push(fx - wl, yy, fx + wl, yy - u * 0.08);
    }
    lines(ctx, brace, steel, 0.7);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + s * u * 0.05, top - u * 0.03, u * 0.06, 0, Math.PI * 2);
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    shape(
      ctx,
      [fx + u * 0.1, y, fx + u * 0.1, y - u * 0.15, fx + u * 0.4, y - u * 0.15, fx + u * 0.4, y],
      p.far('#a8735a'),
      p.ink,
      0.6,
    );
  },
  campanile(ctx, x, y, u, p) {
    mound(ctx, x, y, u * 0.6, u * 0.2, p);
    const wall = p.far('#e3d5bd');
    const shade = p.far('#c4b59c');
    const b = y - u * 0.18;
    const w = u * 0.07;
    const top = y - u * 0.82;
    shape(ctx, [x - w, b, x - w, top, x + w, top, x + w, b], wall, null);
    shape(ctx, [x + w * 0.25, b, x + w * 0.25, top, x + w, top, x + w, b], shade, null);
    shape(ctx, [x - w, b, x - w, top, x + w, top, x + w, b], null, p.ink);
    // The belfry: two arches, a cornice, a pointed roof.
    const arch: number[] = [];
    for (const ax of [-0.45, 0.35])
      arch.push(x + w * ax, top + u * 0.05, x + w * ax, top + u * 0.13);
    lines(ctx, arch, p.ink, 1.4);
    lines(
      ctx,
      [
        x - w * 1.2,
        top,
        x + w * 1.2,
        top,
        x - w * 1.1,
        top + u * 0.17,
        x + w * 1.1,
        top + u * 0.17,
      ],
      p.ink,
      0.7,
    );
    shape(ctx, [x - w * 1.15, top, x, top - u * 0.16, x + w * 1.15, top], p.far('#b9634c'), p.ink);
    shape(
      ctx,
      [x + u * 0.12, b, x + u * 0.12, b - u * 0.16, x + u * 0.42, b - u * 0.16, x + u * 0.42, b],
      wall,
      p.ink,
      0.6,
    );
    shape(
      ctx,
      [x + u * 0.1, b - u * 0.16, x + u * 0.27, b - u * 0.22, x + u * 0.44, b - u * 0.16],
      p.far('#b9634c'),
      null,
    );
    for (const cx of [-0.22, -0.3]) {
      const c = x + u * cx;
      ctx.beginPath();
      ctx.ellipse(c, b - u * 0.2, u * 0.035, u * 0.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = p.far('#3f5e3a');
      ctx.fill();
    }
  },
  ruin(ctx, x, y, u, p) {
    mound(ctx, x, y, u * 0.8, u * 0.32, p, '#8f9a78');
    // (a weathered grey-brown, darker than it looks up close: the haze lays a pale veil over
    // it, and a pale stone dissolved into a ghost)
    const lit = p.far('#a39985');
    const stone = p.far('#878172');
    const shade = p.far('#5f5b53');
    const b = y - u * 0.28;
    const w = u * 0.18;
    // A broken curtain wall running off to the left, a gap fallen in it, and the stump of a
    // corner tower at its end.
    const curtain = [
      x - u * 0.56,
      b,
      x - u * 0.56,
      b - u * 0.3,
      x - u * 0.5,
      b - u * 0.34,
      x - u * 0.44,
      b - u * 0.27,
      x - u * 0.44,
      b - u * 0.17,
      x - u * 0.38,
      b - u * 0.2,
      x - u * 0.33,
      b - u * 0.07,
      x - u * 0.28,
      b - u * 0.06,
      x - u * 0.25,
      b - u * 0.16,
      x - w,
      b - u * 0.2,
      x - w,
      b,
    ];
    shape(ctx, curtain, stone, p.ink, 0.7);
    shape(
      ctx,
      [x - u * 0.5, b, x - u * 0.5, b - u * 0.3, x - u * 0.44, b - u * 0.27, x - u * 0.44, b],
      shade,
      null,
    );
    // A keep with its top broken off, jagged against the sky: its face to the sun and its
    // side in shade.
    const keep = [
      x - w,
      b,
      x - w,
      b - u * 0.62,
      x - w * 0.5,
      b - u * 0.68,
      x - w * 0.2,
      b - u * 0.55,
      x + w * 0.3,
      b - u * 0.6,
      x + w * 0.5,
      b - u * 0.45,
      x + w,
      b - u * 0.5,
      x + w,
      b,
    ];
    shape(ctx, keep, lit, null);
    shape(
      ctx,
      [
        x + w * 0.3,
        b,
        x + w * 0.3,
        b - u * 0.6,
        x + w * 0.5,
        b - u * 0.45,
        x + w,
        b - u * 0.5,
        x + w,
        b,
      ],
      shade,
      null,
    );
    // Its courses of stone, faint.
    const courses: number[] = [];
    for (let k = 1; k < 10; k++) {
      const cy = b - u * 0.06 * k;
      const top = cy < b - u * 0.44 ? x + w * 0.3 : x + w;
      if (cy > b - u * 0.54) courses.push(x - w, cy, top, cy);
    }
    lines(ctx, courses, p.ink, 0.5, 0.25);
    shape(ctx, keep, null, p.ink, 0.9);
    // Its windows open to the sky behind: arched holes through the stone, a sill of shade
    // under each.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const [wx, wy, ww, wh] of [
      [-0.45, 0.24, 0.2, 0.12],
      [0.0, 0.42, 0.14, 0.08],
      [-0.55, 0.47, 0.12, 0.06],
      [-1.75, 0.18, 0.13, 0.06],
    ]) {
      const cx = x + w * wx;
      const r = w * ww;
      const sill = b - u * wy;
      ctx.beginPath();
      ctx.moveTo(cx - r, sill);
      ctx.lineTo(cx - r, sill - u * wh);
      ctx.arc(cx, sill - u * wh, r, Math.PI, 0);
      ctx.lineTo(cx + r, sill);
      ctx.closePath();
      ctx.fillStyle = '#000';
      ctx.fill();
    }
    ctx.restore();
    // Rubble fallen at its foot.
    shape(
      ctx,
      [x + w, b, x + w, b - u * 0.16, x + u * 0.5, b - u * 0.08, x + u * 0.55, b],
      stone,
      p.ink,
      0.6,
    );
  },
  pagoda(ctx, x, y, u, p) {
    const wall = p.far('#d65a4a');
    const roof = p.far('#4a4f5c');
    const tiers = 5;
    for (let k = 0; k < tiers; k++) {
      const w = u * (0.16 - k * 0.02);
      const b = y - u * k * 0.15;
      const t = b - u * 0.09;
      shape(ctx, [x - w, b, x - w, t, x + w, t, x + w, b], wall, p.ink, 0.5);
      // The roof sweeps out and curls up at its ends.
      const rw = w * 2.1;
      ctx.beginPath();
      ctx.moveTo(x - rw, t - u * 0.015);
      ctx.quadraticCurveTo(x - rw * 0.5, t + u * 0.005, x - w * 0.6, t - u * 0.06);
      ctx.lineTo(x + w * 0.6, t - u * 0.06);
      ctx.quadraticCurveTo(x + rw * 0.5, t + u * 0.005, x + rw, t - u * 0.015);
      ctx.lineTo(x + rw * 0.9, t + u * 0.005);
      ctx.lineTo(x - rw * 0.9, t + u * 0.005);
      ctx.closePath();
      ctx.fillStyle = roof;
      ctx.fill();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const top = y - u * tiers * 0.15 + u * 0.06;
    lines(ctx, [x, top, x, top - u * 0.2], p.ink, 1);
    const rings: number[] = [];
    for (let k = 1; k < 5; k++)
      rings.push(x - u * 0.02, top - u * 0.04 * k, x + u * 0.02, top - u * 0.04 * k);
    lines(ctx, rings, p.ink, 0.6);
  },
  massif(ctx, x, y, u, p) {
    // A broad mountain alone on the plain, its flat top white with snow.
    const rock = p.far('#8f8a90');
    const pts = [
      x - u * 1.4,
      y,
      x - u * 0.5,
      y - u * 0.8,
      x - u * 0.25,
      y - u * 0.92,
      x + u * 0.3,
      y - u * 0.9,
      x + u * 0.55,
      y - u * 0.75,
      x + u * 1.3,
      y,
    ];
    shape(ctx, pts, rock, null);
    shape(
      ctx,
      [x + u * 0.1, y, x + u * 0.3, y - u * 0.9, x + u * 0.55, y - u * 0.75, x + u * 1.3, y],
      p.far('#74707a'),
      null,
    );
    shape(
      ctx,
      [
        x - u * 0.5,
        y - u * 0.8,
        x - u * 0.25,
        y - u * 0.92,
        x + u * 0.3,
        y - u * 0.9,
        x + u * 0.55,
        y - u * 0.75,
        x + u * 0.42,
        y - u * 0.7,
        x + u * 0.2,
        y - u * 0.78,
        x - u * 0.05,
        y - u * 0.72,
        x - u * 0.3,
        y - u * 0.76,
      ],
      '#f4f6f8',
      null,
    );
    shape(ctx, pts, null, p.ink, 0.9);
    // Flat-topped trees at its foot.
    for (let k = 0; k < 4; k++) {
      const tx = x + (k - 1.5) * u * 0.55 + hash(k) * u * 0.1;
      const ty = y - u * 0.02;
      lines(ctx, [tx, ty, tx, ty - u * 0.12], p.ink, 0.8);
      ctx.beginPath();
      ctx.ellipse(tx, ty - u * 0.14, u * 0.12, u * 0.03, 0, 0, Math.PI * 2);
      ctx.fillStyle = p.far('#5a6a3a');
      ctx.fill();
    }
  },
  pyramids(ctx, x, y, u, p) {
    for (const [dx, s] of [
      [0.55, 0.6],
      [-0.15, 1],
    ] as const) {
      const cx = x + u * dx;
      const h = u * s;
      shape(
        ctx,
        [cx - h * 0.85, y, cx - h * 0.05, y - h, cx + h * 0.15, y],
        p.far('#e3c48a'),
        null,
      );
      shape(ctx, [cx - h * 0.05, y - h, cx + h * 0.8, y, cx + h * 0.15, y], p.far('#c49a62'), null);
      shape(ctx, [cx - h * 0.85, y, cx - h * 0.05, y - h, cx + h * 0.8, y], null, p.ink, 0.9);
      lines(ctx, [cx - h * 0.05, y - h, cx + h * 0.15, y], p.ink, 0.6, 0.6);
      const courses: number[] = [];
      for (let k = 1; k < 6; k++) {
        const t = k / 6;
        courses.push(
          cx - h * 0.85 + h * 0.8 * t,
          y - h * t,
          cx - h * 0.05 + h * 0.2 * (1 - t),
          y - h * t,
        );
      }
      lines(ctx, courses, p.ink, 0.4, 0.35);
    }
  },
  cone(ctx, x, y, u, p) {
    // A volcano: flanks that sweep up concave to a notched crater, gullies running down them
    // (lit on the left, in shade on the right), a winding tongue of lava glowing in its own
    // halo, and a plume billowing up and leaning with the wind, lit on the sun's side.
    const rock = p.far('#5a4f4d');
    const shade = p.far('#433a3a');
    const lit = p.far('#76696a');
    const top = y - u * 0.82;
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(x - u * 1.15, y);
      ctx.quadraticCurveTo(x - u * 0.5, y - u * 0.32, x - u * 0.2, top);
      ctx.lineTo(x - u * 0.1, top + u * 0.03);
      ctx.lineTo(x + u * 0.04, top + u * 0.01);
      ctx.lineTo(x + u * 0.2, top);
      ctx.quadraticCurveTo(x + u * 0.52, y - u * 0.3, x + u * 1.1, y);
      ctx.closePath();
    };
    outline();
    ctx.fillStyle = rock;
    ctx.fill();
    ctx.save();
    outline();
    ctx.clip();
    // (the shaded side, then the lit one: each a sweep from the crest down)
    ctx.beginPath();
    ctx.moveTo(x + u * 0.04, top);
    ctx.quadraticCurveTo(x + u * 0.12, y - u * 0.4, x + u * 0.36, y);
    ctx.lineTo(x + u * 1.2, y);
    ctx.lineTo(x + u * 0.3, top - u * 0.1);
    ctx.closePath();
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - u * 0.2, top);
    ctx.quadraticCurveTo(x - u * 0.34, y - u * 0.35, x - u * 0.72, y);
    ctx.lineTo(x - u * 1.2, y);
    ctx.lineTo(x - u * 0.3, top - u * 0.1);
    ctx.closePath();
    ctx.fillStyle = lit;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Gullies: thin dark grooves fanning down, a light lip beside each on the lit side.
    const gullies: [number, number][] = [
      [-0.16, -0.95],
      [-0.08, -0.62],
      [0.0, -0.3],
      [0.08, 0.15],
      [0.13, 0.5],
      [0.17, 0.85],
    ];
    for (const [g0, g1] of gullies) {
      const x0 = x + u * g0;
      const x1 = x + u * g1;
      ctx.beginPath();
      ctx.moveTo(x0, top + u * 0.04);
      ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.35, y - u * 0.35, x1, y);
      ctx.strokeStyle = shade;
      ctx.lineWidth = u * 0.025;
      ctx.stroke();
      if (g1 < 0) {
        ctx.beginPath();
        ctx.moveTo(x0 - u * 0.02, top + u * 0.06);
        ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.35 - u * 0.025, y - u * 0.35, x1 - u * 0.03, y);
        ctx.strokeStyle = p.far('#8d8182');
        ctx.lineWidth = u * 0.012;
        ctx.stroke();
      }
    }
    // The lava: a glow on the rock round it, then the tongue, then its bright core.
    const lava = (w: number) => {
      ctx.beginPath();
      ctx.moveTo(x - u * 0.06, top + u * 0.02);
      ctx.bezierCurveTo(
        x - u * 0.02,
        y - u * 0.55,
        x - u * 0.24,
        y - u * 0.45,
        x - u * 0.2,
        y - u * 0.28,
      );
      ctx.bezierCurveTo(x - u * 0.16, y - u * 0.14, x - u * 0.36, y - u * 0.08, x - u * 0.42, y);
      ctx.lineWidth = u * w;
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(240,110,50,0.22)';
    lava(0.16);
    ctx.strokeStyle = '#e8642c';
    lava(0.06);
    ctx.strokeStyle = '#ffc46a';
    lava(0.022);
    ctx.lineCap = 'butt';
    ctx.restore();
    outline();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // A warm glow over the crater, from the fire inside.
    disc(ctx, x - u * 0.06, top, u * 0.14, 'rgba(255,140,70,0.25)');
    // The plume: billows rising and leaning, each grey with a lit cap on the sun's side.
    // (straight up out of the crater first, then bent over by the wind; billows of their own
    // sizes, set off to either side of the column)
    for (let k = 0; k < 7; k++) {
      const bend = k * k * 0.009;
      const bx = x - u * 0.04 + u * (bend + (k % 2 ? 0.035 : -0.03));
      const by = top - u * (0.07 + k * 0.065 - bend * 0.25);
      const r = u * (0.07 + k * 0.016) * (k % 3 === 1 ? 1.15 : 1);
      const a = 0.85 - k * 0.08;
      disc(ctx, bx, by, r, `rgba(84,74,76,${a})`);
      disc(ctx, bx - r * 0.3, by - r * 0.3, r * 0.62, `rgba(150,138,140,${a * 0.7})`);
    }
  },
  earth(ctx, x, y, u, p) {
    // The Earth hanging over the lunar hills: oceans lighter toward the sun, green and ochre
    // land, swirls of cloud, a deep blue night on the far side with a few towns lit in it, and
    // the air round it lit all the way round, so the disc keeps its round against space.
    const r = u * 0.27;
    const cy = y - u * 0.7;
    disc(ctx, x, cy, r * 1.32, 'rgba(120,180,255,0.1)');
    disc(ctx, x, cy, r * 1.14, 'rgba(150,200,255,0.2)');
    disc(ctx, x, cy, r, '#3170b8');
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.clip();
    // (the oceans lighter toward the sun, in two soft steps)
    disc(ctx, x - r * 0.18, cy - r * 0.2, r * 0.85, 'rgba(80,150,220,0.8)');
    disc(ctx, x - r * 0.35, cy - r * 0.4, r * 0.45, 'rgba(130,190,240,0.55)');
    const blob = (pts: number[], fill: string) => {
      ctx.beginPath();
      ctx.moveTo(x + r * pts[0], cy + r * pts[1]);
      for (let i = 2; i < pts.length; i += 4)
        ctx.quadraticCurveTo(
          x + r * pts[i],
          cy + r * pts[i + 1],
          x + r * pts[i + 2],
          cy + r * pts[i + 3],
        );
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    // (a continent down the middle, another to the west, a third peeking in at the north)
    blob(
      [
        -0.2, -0.45, 0.1, -0.6, 0.3, -0.38, 0.45, -0.2, 0.32, 0.05, 0.25, 0.35, 0.05, 0.62, -0.08,
        0.3, -0.05, 0.05, -0.28, -0.1, -0.2, -0.45,
      ],
      '#78a85a',
    );
    blob(
      [-0.12, -0.42, 0.1, -0.52, 0.28, -0.35, 0.15, -0.22, -0.05, -0.25, -0.18, -0.3, -0.12, -0.42],
      '#d8bf7c',
    );
    blob(
      [-0.85, 0.0, -0.7, -0.25, -0.55, -0.05, -0.5, 0.25, -0.65, 0.45, -0.8, 0.3, -0.85, 0.0],
      '#6f9f55',
    );
    blob(
      [0.1, -0.95, 0.35, -0.85, 0.55, -0.72, 0.3, -0.7, 0.1, -0.78, 0.0, -0.86, 0.1, -0.95],
      '#78a85a',
    );
    // Cloud: a swirl and long bands, white.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineCap = 'round';
    for (const [x0, y0, cx1, cy1, x1, y1, w] of [
      [-0.75, -0.55, -0.3, -0.75, 0.15, -0.62, 0.07],
      [-0.6, 0.55, -0.1, 0.35, 0.4, 0.55, 0.06],
      [0.35, -0.1, 0.6, -0.25, 0.85, -0.05, 0.05],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x + r * x0, cy + r * y0);
      ctx.quadraticCurveTo(x + r * cx1, cy + r * cy1, x + r * x1, cy + r * y1);
      ctx.lineWidth = r * w;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x - r * 0.42, cy + r * 0.12, r * 0.14, 0.3, Math.PI * 1.7);
    ctx.lineWidth = r * 0.06;
    ctx.stroke();
    // The night: a crescent on the lower right, deep blue, not black.
    ctx.beginPath();
    ctx.arc(x, cy, r * 1.02, -Math.PI * 0.32, Math.PI * 0.68);
    ctx.bezierCurveTo(
      x - r * 0.1,
      cy + r * 0.55,
      x + r * 0.5,
      cy - r * 0.1,
      x + r * 0.53,
      cy - r * 0.86,
    );
    ctx.closePath();
    ctx.fillStyle = 'rgba(16,26,66,0.72)';
    ctx.fill();
    for (const [dx, dy] of [
      [0.55, 0.35],
      [0.62, 0.15],
      [0.4, 0.55],
      [0.7, -0.1],
      [0.3, 0.7],
    ])
      disc(ctx, x + r * dx, cy + r * dy, Math.max(0.6, r * 0.025), 'rgba(255,214,130,0.9)');
    ctx.restore();
    // The lit air round it.
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.99, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(160,210,255,0.85)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.98, Math.PI * 0.75, Math.PI * 1.6);
    ctx.strokeStyle = 'rgba(235,248,255,0.9)';
    ctx.lineWidth = Math.max(0.8, r * 0.03);
    ctx.stroke();
    ctx.lineCap = 'butt';
    void p;
  },
};
