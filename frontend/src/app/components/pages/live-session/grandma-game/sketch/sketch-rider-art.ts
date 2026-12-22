/**
 * The two riders seen from behind, inked and washed like the scenery. Drawn in centimetres
 * around the rear wheel's contact point, y up negative. The racer crouches on a road bike in
 * the polka-dot jersey; grandma sits upright on her city bike, the basket on the rack behind
 * her with the baguette and a few tulips.
 *
 * Limbs are rounded shapes guided by a few points (see `smoothPath`), painted in watercolour
 * and inked with the hand-drawn pen. Every part restarts the pen (see `Pen.restart`), so a
 * leg in another position does not change how the rest of the rider is traced: the pedal
 * positions are baked one by one and must read as the same drawing.
 */
import { Ctx, GRAPHITE, INK, PAPER, Pen, StrokeStyle, smoothPath } from './sketch-ink';
import type { Light } from './sketch-looks';

const SKIN = '#edc3a4';
const SKIN_SHADE = '#c98f6e';
const SCARF = '#c2412d';
const BREAD = '#e2b56a';
const BANANA = '#f0c419';
const WICKER = '#c79a5b';
const CARDIGAN = '#b3a1d8';
const PATCH = '#8d7bb6';
const SKIRT = '#7f9ac4';
const STOCKING = '#e6d6c4';
const HAIR = '#d6d1ca';
const HAIR_RACER = '#6b4a3a';
const HELMET = '#f2c230';
const DOTS = '#d8452f';
const LIGHT = '#d8452f';
const GOLD = '#e0b23a';
const LEOPARD = '#dcae62';
const SPOT = '#6b4a2a';
const BROWN = '#6b4a3a';
const GLOVE = '#3a3530';
const SHOE = '#f3efe6';
const MUDGUARD = '#5c8f55';
const TULIPS = ['#d8452f', '#f2c230', '#e9a3ad'];

/** Grandma's outfits, as bits of `RiderLook.outfits`. */
export const OUTFIT = { flowerHelmet: 1, leopardCardigan: 2, goldenBike: 4 } as const;

/** The racer's saddle and hips, and grandma's (she sits higher, upright). */
const RACER_HIP = -97;
const GRANDMA_HIP = -100;
/** The bottom bracket, and the crank length. */
const CRANK_Y = -28;
const CRANK_R = 16;

interface Kit {
  pen: Pen;
  ctx: Ctx;
  /** Normal, fine and hairline pen lines. */
  s: StrokeStyle;
  thin: StrokeStyle;
  hair: StrokeStyle;
  /** Next part number for `Pen.restart`. */
  part: number;
}

/** Seated, standing on the pedals (a steep climb), or tucked low (a fast descent). */
export type RiderPose = 'seated' | 'standing' | 'tuck';

/**
 * The shadow a rider casts on the road, in centimetres around the rear wheel's contact
 * point: where its middle lies (x right, y toward the camera), how long and wide it is,
 * and how it is turned. `hard`: the sun is out (a hatched shadow); else a soft pale pool.
 */
export interface CastShadow {
  x: number;
  y: number;
  rx: number;
  ry: number;
  turn: number;
  hard: boolean;
}

/** By day, the sun high to the right of the road: what the riders were always drawn with. */
const NOON_SHADOW: CastShadow = { x: 14, y: 2, rx: 38, ry: 6.5, turn: 0, hard: true };

/**
 * The shadow in `light`. The sun is ahead of the riders, over the road: the shadow falls
 * back toward the camera, to the side away from the sun, longer the lower the sun stands.
 * Without a sun (overcast) only a soft pool lies under the wheels.
 */
export function shadowFor(light: Light | null): CastShadow {
  if (!light) return NOON_SHADOW;
  if (!light.sun) return { x: 0, y: 1.5, rx: 26, ry: 5, turn: 0, hard: false };
  // From the middle of the screen to the sun, -0.5 (far left) to 0.5 (far right).
  const side = Math.max(-0.5, Math.min(0.5, light.sun.x - 0.5));
  // 0 high (noon) to 1 low (dusk).
  const low = Math.max(0, Math.min(1, (light.sun.y - 0.18) / 0.2));
  const away = -Math.sign(side) * Math.min(1, Math.abs(side) * 4);
  // It must stay inside the baked rider (sketch-riders' BOX, a size that leaves the sprite
  // sheet its room): a low sun lengthens it sideways more than toward the camera.
  return {
    x: away * (5 + low * 6),
    y: 2 + low * 1.5,
    rx: 30 + low * 6,
    ry: 6.5 + low,
    turn: away * (0.03 + low * 0.05),
    hard: true,
  };
}

/** How far the hips rise off the saddle standing, and drop tucked, cm. */
const STAND_LIFT = 13;
const TUCK_DROP = 9;

/** One rider, in a context already scaled to centimetres; `k` is screen px per cm. */
export function paintRider(
  ctx: Ctx,
  k: number,
  grandma: boolean,
  crank: number,
  boil: number,
  outfits: number,
  pose: RiderPose = 'seated',
  cast: CastShadow = NOON_SHADOW,
): void {
  const lw = Math.max(1, Math.min(2.6, 2.4 * k)) / k;
  const pen = new Pen(ctx, (grandma ? 7 : 3) * 9973 + boil * 31);
  const kit: Kit = {
    pen,
    ctx,
    s: { width: lw, rough: 0.55 },
    thin: { width: lw * 0.6, double: false, rough: 0.4 },
    hair: { width: lw * 0.4, double: false, rough: 0.3 },
    part: 0,
  };
  next(kit);
  castShadow(kit, k, cast);
  if (grandma) paintGrandma(kit, crank, outfits);
  else paintRacer(kit, crank, pose);
}

function next(kit: Kit): Pen {
  kit.pen.restart(kit.part++);
  return kit.pen;
}

function bounds(pts: readonly number[]): number[] {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 2) {
    l = Math.min(l, pts[i]);
    r = Math.max(r, pts[i]);
    t = Math.min(t, pts[i + 1]);
    b = Math.max(b, pts[i + 1]);
  }
  return [l, t, r, b];
}

/**
 * A rounded shape guided by `pts`, painted then inked. `shade` hatches it from that x to
 * its right side: the light comes from the upper left.
 */
function soft(
  kit: Kit,
  pts: number[],
  color: string,
  opts: {
    wash?: boolean;
    shade?: number;
    style?: StrokeStyle;
    shadeGap?: number;
    /** Skin: shaded with a wash only. */
    bare?: boolean;
  } = {},
): Path2D {
  const pen = next(kit);
  const path = smoothPath(pts, true);
  const box = bounds(pts);
  const wash = opts.wash ?? true;
  kit.ctx.fillStyle = wash ? PAPER : color;
  kit.ctx.fill(path);
  if (wash) pen.wash(path, color, box);
  if (opts.shade !== undefined) shade(kit, path, box, opts.shade, opts.shadeGap, !opts.bare);
  next(kit).curve(pts, true, opts.style ?? kit.s);
  return path;
}

/**
 * Shade inside `path`, right of `from`: a soft darker wash, and on clothes (`hatched`) a few
 * pen strokes over it. Hatching on skin reads as stripes.
 */
function shade(
  kit: Kit,
  path: Path2D,
  box: number[],
  from: number,
  gap = 3.2,
  hatched = true,
): void {
  const [, t, r, b] = box;
  if (from >= r) return;
  const ctx = kit.ctx;
  ctx.save();
  ctx.clip(path);
  const soft = ctx.createLinearGradient(from - 1.5, 0, from + 4, 0);
  soft.addColorStop(0, 'rgba(60,45,35,0)');
  soft.addColorStop(1, 'rgba(60,45,35,0.2)');
  ctx.fillStyle = soft;
  ctx.fillRect(from - 1.5, t, r - from + 1.5, b - t);
  if (hatched)
    next(kit).hatch(
      from,
      t,
      r - from,
      b - t,
      gap * 1.4 * (kit.s.width ?? 1),
      1.1,
      { width: (kit.s.width ?? 1) * 0.32, color: GRAPHITE },
      undefined,
      gap * 1.4,
    );
  ctx.restore();
}

function castShadow(kit: Kit, k: number, c: CastShadow): void {
  const ctx = kit.ctx;
  // A pale wash on the road, and a few strokes of hatching over it, away from the sun.
  ctx.save();
  ctx.globalAlpha *= c.hard ? 0.16 : 0.12;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, c.rx, c.ry, c.turn, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (!c.hard) return;
  const clip = new Path2D();
  const inset = Math.sign(c.x || 1) * 4;
  clip.ellipse(c.x + inset, c.y, c.rx * 0.84, c.ry * 0.85, c.turn, 0, Math.PI * 2);
  next(kit).hatch(
    c.x - c.rx - 2,
    c.y - c.ry - 4,
    c.rx * 2 + 4,
    c.ry * 2 + 8,
    3.4 / k,
    -0.3,
    { width: (kit.s.width ?? 1) * 0.45, color: GRAPHITE },
    clip,
  );
}

// ---------------------------------------------------------------------------------------
// Bikes

/** The rear wheel edge-on: tyre, rim glint, and the hub. */
function rearWheel(kit: Kit): void {
  const ctx = kit.ctx;
  next(kit).disc(0, -34, 3.6, 34, kit.s, INK);
  // Light catching the left of the tyre.
  ctx.save();
  ctx.globalAlpha *= 0.45;
  next(kit).line(-1.4, -60, -1.4, -10, { ...kit.hair, color: PAPER, width: kit.thin.width });
  ctx.restore();
}

function roadBike(kit: Kit): void {
  const { s, thin } = kit;
  rearWheel(kit);
  // Cassette and derailleur on the drive side.
  next(kit).shape([-4.5, -37.5, 4.5, -37.5, 4.5, -30.5, -4.5, -30.5], thin, INK);
  next(kit).shape([5, -34, 11, -32, 10.5, -22, 6, -23.5], thin, '#8a8378');
  next(kit).line(8, -22, 9, -18, thin);
  // Seat stays to the brake, seatpost, rear light.
  for (const side of [-1, 1]) next(kit).line(side * 4.2, -37, side * 2.6, -86, thin);
  next(kit).shape([-5.5, -68, 5.5, -68, 4.5, -64, -4.5, -64], thin, '#8a8378');
  next(kit).line(0, -86, 0, -94, { ...s, width: (s.width ?? 1) * 1.2 });
  next(kit).disc(0, -80, 2, 2.6, thin, LIGHT);
  // Saddle, its back end showing under the shorts.
  next(kit).shape([-7.5, -92, 7.5, -92, 6.5, -88.5, -6.5, -88.5], thin, INK);
  // Drops of the handlebar either side of the rider.
  for (const side of [-1, 1])
    next(kit).curve(
      [side * 20, -114, side * 25, -111, side * 26, -104, side * 23, -99, side * 20, -99],
      false,
      s,
    );
}

function cityBike(kit: Kit, golden: boolean): void {
  const { s, thin } = kit;
  const metal = golden ? GOLD : '#8a8378';
  rearWheel(kit);
  next(kit).shape([-4, -37, 4, -37, 4, -31, -4, -31], thin, INK);
  for (const side of [-1, 1])
    next(kit).line(side * 4.5, -36, side * 3, -84, golden ? { ...s, color: GOLD } : thin);
  // The mudguard over the wheel, its red reflector, and the rack's struts.
  soft(
    kit,
    [-5.5, -70, 0, -73.5, 5.5, -70, 4.6, -44, 0, -42.5, -4.6, -44],
    golden ? GOLD : MUDGUARD,
    {
      style: thin,
      shade: 1.5,
    },
  );
  next(kit).disc(0, -51, 2.2, 3.4, thin, LIGHT);
  for (const side of [-1, 1])
    next(kit).line(side * 5, -36, side * 13, -72, { ...thin, color: INK });
  next(kit).shape([-15, -74, 15, -74, 15, -71, -15, -71], thin, metal);
  // Upright bars: the grips sweep back toward her.
  for (const side of [-1, 1])
    next(kit).curve(
      [side * 17, -118, side * 24, -119, side * 29, -115, side * 30, -111],
      false,
      golden ? { ...s, color: GOLD, width: (s.width ?? 1) * 1.3 } : s,
    );
}

// ---------------------------------------------------------------------------------------
// Legs

interface LegPose {
  hipX: number;
  hipY: number;
  kneeX: number;
  kneeY: number;
  ankleX: number;
  ankleY: number;
  footY: number;
}

/**
 * Where one leg is at crank angle `crank`. Seen from behind the pedal goes up and down; a
 * leg bent more brings its knee up and a little out.
 */
function legPose(side: number, crank: number, hipY: number, hipW: number): LegPose {
  const footY = CRANK_Y - side * Math.sin(crank) * CRANK_R;
  const ankleY = footY - 8;
  const reach = ankleY - hipY;
  const bend = Math.min(1, Math.max(0, (78 - reach) / 32));
  return {
    hipX: side * hipW,
    hipY,
    kneeX: side * (13 + bend * 3.5),
    kneeY: hipY + reach * 0.44 + 4 - bend * 3,
    ankleX: side * 11,
    ankleY,
    footY,
  };
}

/** Thigh, calf and shoe of one leg; `cuff` paints what covers the top of the thigh. */
function leg(
  kit: Kit,
  side: number,
  p: LegPose,
  colors: { skin: string; shade: string; shoe: string; sole: string },
  cuff: (thigh: { x: number; y: number }[]) => void,
): void {
  const { kneeX, kneeY, ankleX, ankleY, footY, hipX, hipY } = p;
  const calfY = kneeY + (ankleY - kneeY) * 0.32;
  // Calf first: the thigh's knee overlaps it.
  soft(
    kit,
    [
      kneeX - side * 5.2,
      kneeY,
      kneeX + side * 5.4,
      kneeY - 1,
      kneeX + side * 7.2,
      calfY,
      ankleX + side * 3.2,
      ankleY - 3,
      ankleX + side * 2.6,
      ankleY + 1,
      ankleX - side * 2.8,
      ankleY + 1,
      ankleX - side * 3.4,
      ankleY - 4,
      kneeX - side * 6.4,
      calfY + 2,
    ],
    colors.skin,
    { shade: side > 0 ? kneeX : ankleX + 1.5, bare: true },
  );
  const thigh = [
    hipX + side * 8.6,
    hipY - 3,
    (hipX + kneeX) / 2 + side * 8.4,
    (hipY + kneeY) / 2,
    kneeX + side * 5.8,
    kneeY - 1,
    kneeX + side * 4.4,
    kneeY + 2.8,
    kneeX - side * 4.8,
    kneeY + 1.8,
    (hipX + kneeX) / 2 - side * 6.6,
    (hipY + kneeY) / 2 + 1,
    hipX - side * 7.4,
    hipY + 1,
  ];
  soft(kit, thigh, colors.skin, { shade: side > 0 ? hipX + 3 : hipX + 7, bare: true });
  cuff([
    { x: hipX + side * 8.8, y: hipY - 3 },
    { x: hipX - side * 7.6, y: hipY + 1 },
    { x: (hipX + kneeX) / 2 + side * 8.8, y: (hipY + kneeY) / 2 - 2.5 },
    { x: (hipX + kneeX) / 2 - side * 6.9, y: (hipY + kneeY) / 2 + 0.5 },
  ]);
  // The shoe from behind: heel cup and sole, the toe hidden ahead.
  soft(
    kit,
    [
      ankleX - 4,
      ankleY + 0.5,
      ankleX + 4,
      ankleY + 0.5,
      ankleX + side * 5,
      footY + 3,
      ankleX - side * 4.6,
      footY + 3,
    ],
    colors.shoe,
    { wash: false, style: kit.thin },
  );
  next(kit).line(ankleX - 4.6, footY + 3.2, ankleX + 4.8, footY + 3.2, {
    ...kit.s,
    color: colors.sole,
    double: false,
  });
}

// ---------------------------------------------------------------------------------------
// The racer

function paintRacer(kit: Kit, crank: number, pose: RiderPose = 'seated'): void {
  const { ctx, thin } = kit;
  roadBike(kit);
  const colors = { skin: SKIN, shade: SKIN_SHADE, shoe: SHOE, sole: INK };
  // Standing, the hips ride over the saddle and swing over the pedal going down; tucked,
  // they slide back and down.
  const standing = pose === 'standing';
  const hipY = RACER_HIP - (standing ? STAND_LIFT : 0);
  // The leg nearer the top of its stroke is drawn first: the other one is in front of it.
  const sides = Math.sin(crank) > 0 ? [-1, 1] : [1, -1];
  for (const side of sides) {
    const p = legPose(side, crank, hipY, 8.5);
    leg(kit, side, p, colors, ([outer, inner, cuffOut, cuffIn]) => {
      // Black shorts down the thigh, a gripper band at the hem.
      soft(
        kit,
        [outer.x, outer.y, cuffOut.x, cuffOut.y, cuffIn.x, cuffIn.y, inner.x, inner.y],
        INK,
        {
          wash: false,
        },
      );
      next(kit).line(cuffOut.x, cuffOut.y + 0.4, cuffIn.x, cuffIn.y + 0.4, {
        ...thin,
        color: '#4a4540',
      });
    });
    // White socks above the shoe.
    soft(
      kit,
      [
        p.ankleX - 3.4,
        p.ankleY - 6,
        p.ankleX + 3.4,
        p.ankleY - 6,
        p.ankleX + 3,
        p.ankleY + 1,
        p.ankleX - 3,
        p.ankleY + 1,
      ],
      PAPER,
      { wash: false, style: thin },
    );
  }
  // The body rocks a little with each pedal stroke, around the saddle: much more standing.
  ctx.save();
  if (standing) {
    ctx.translate(Math.sin(crank) * 4.5, -STAND_LIFT);
    ctx.rotate(Math.sin(crank) * 0.05);
  } else {
    ctx.translate(Math.sin(crank) * 1.4, 0);
    ctx.rotate(Math.sin(crank) * 0.012);
  }
  if (pose === 'tuck') {
    // Low and flat over the top tube: from behind, wider and shorter, the head sunk in.
    ctx.translate(0, RACER_HIP + TUCK_DROP);
    ctx.scale(1.06, 0.8);
    ctx.translate(0, -RACER_HIP);
  }
  // Bib shorts over the saddle, a sheen on the left.
  soft(kit, [-17, -107, 17, -107, 16, -95, 7, -91, -7, -91, -16, -95], INK, { wash: false });
  next(kit).curve([-12, -104, -13, -98, -9, -94], false, { ...kit.hair, color: '#6b655e' });
  jersey(kit);
  for (const side of [-1, 1]) racerArm(kit, side);
  racerHead(kit);
  ctx.restore();
}

/** The polka-dot jersey of the best climber, leaning forward: wide and short from behind. */
function jersey(kit: Kit): void {
  const { ctx, thin, hair } = kit;
  const back = [
    -16, -105, -22, -124, -23, -137, -12, -147, 0, -148.5, 12, -147, 23, -137, 22, -124, 16, -105,
  ];
  const path = soft(kit, back, PAPER, { wash: false });
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = DOTS;
  for (let row = 0; row < 7; row++)
    for (let col = -4; col <= 4; col++) {
      ctx.beginPath();
      ctx.arc(col * 6.4 + (row % 2) * 3.2, -145 + row * 6.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  ctx.restore();
  shade(kit, path, bounds(back), 7, 3);
  // Side seams, the pockets bulging with food, a banana poking out.
  next(kit).curve([-19, -110, -21, -124, -20, -136], false, hair);
  next(kit).curve([19, -110, 21, -124, 20, -136], false, hair);
  for (const px of [-11, 0, 11])
    next(kit).curve([px - 5.4, -106, px - 5.2, -114, px + 5.2, -114, px + 5.4, -106], false, thin);
  ctx.beginPath();
  ctx.ellipse(-1, -116.5, 2.6, 6, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = BANANA;
  ctx.fill();
  next(kit).ellipse(-1, -116.5, 2.6, 6, thin);
  // The race number, pinned a little crooked.
  ctx.save();
  ctx.translate(0, -127);
  ctx.rotate(-0.04);
  next(kit).shape([-9, -5.5, 9, -5.5, 9, 5.5, -9, 5.5], thin);
  ctx.font = '800 8px Inter, sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('42', 0, 0.5);
  ctx.fillStyle = GRAPHITE;
  for (const [x, y] of [
    [-7.5, -4],
    [7.5, -4],
    [-7.5, 4],
    [7.5, 4],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // The collar.
  next(kit).curve([-6, -147.5, 0, -145.5, 6, -147.5], false, thin);
}

/** Shoulder to the drops: short sleeve with a cuff stripe, bare forearm, a dark glove. */
function racerArm(kit: Kit, side: number): void {
  const sleeve = [
    side * 15,
    -146,
    side * 24,
    -140,
    side * 28.5,
    -129,
    side * 22,
    -128,
    side * 17,
    -136,
  ];
  const path = soft(kit, sleeve, PAPER, { wash: false });
  kit.ctx.save();
  kit.ctx.clip(path);
  kit.ctx.fillStyle = DOTS;
  for (const [x, y] of [
    [21, -138],
    [25, -132],
    [19, -132],
  ]) {
    kit.ctx.beginPath();
    kit.ctx.arc(side * x, y, 1.8, 0, Math.PI * 2);
    kit.ctx.fill();
  }
  kit.ctx.restore();
  next(kit).line(side * 22, -128.5, side * 28.5, -129.5, { ...kit.thin, color: DOTS });
  soft(
    kit,
    [
      side * 22,
      -129,
      side * 28.5,
      -130,
      side * 27.5,
      -112,
      side * 23.5,
      -104,
      side * 20.5,
      -106,
      side * 22.5,
      -116,
    ],
    SKIN,
    {
      shade: side > 0 ? 25 : -22,
      bare: true,
    },
  );
  soft(kit, [side * 20, -106.5, side * 25, -105.5, side * 26.5, -101, side * 21, -99.5], GLOVE, {
    wash: false,
    style: kit.thin,
  });
}

/** The head low between the shoulders, under its helmet. */
function racerHead(kit: Kit): void {
  const { thin } = kit;
  soft(kit, [-4.5, -147, 4.5, -147, 4, -152, -4, -152], SKIN, { style: thin });
  // Ears, then the hair at the nape.
  for (const side of [-1, 1]) next(kit).disc(side * 9.4, -153.5, 1.8, 2.8, thin, SKIN);
  soft(kit, [-9, -150, -9.5, -158, 0, -161, 9.5, -158, 9, -150, 0, -148.5], HAIR_RACER, {
    style: thin,
  });
  // Shell, its vents, the cradle at the back of the head and the straps.
  const shell = [
    -14.5, -154, -14, -164, -7, -171.5, 0, -172.5, 7, -171.5, 14, -164, 14.5, -154, 6, -156.5, -6,
    -156.5,
  ];
  const path = soft(kit, shell, HELMET, { shade: 6 });
  kit.ctx.save();
  kit.ctx.clip(path);
  for (const vx of [-8, 0, 8])
    next(kit).shape(
      [
        vx - 1.6 - vx * 0.08,
        -168,
        vx + 1.6 - vx * 0.08,
        -168,
        vx + 1.2 + vx * 0.06,
        -159.5,
        vx - 1.2 + vx * 0.06,
        -159.5,
      ],
      kit.hair,
      INK,
    );
  kit.ctx.restore();
  next(kit).curve([-6, -155.5, 0, -153.5, 6, -155.5], false, {
    ...thin,
    width: (thin.width ?? 1) * 1.4,
  });
  next(kit).line(-12.5, -154, -8, -146, kit.hair);
  next(kit).line(12.5, -154, 8, -146, kit.hair);
}

// ---------------------------------------------------------------------------------------
// Grandma

function paintGrandma(kit: Kit, crank: number, outfits: number): void {
  const { ctx } = kit;
  const golden = (outfits & OUTFIT.goldenBike) !== 0;
  const leopard = (outfits & OUTFIT.leopardCardigan) !== 0;
  cityBike(kit, golden);
  const colors = { skin: STOCKING, shade: SKIN_SHADE, shoe: BROWN, sole: '#3a2a22' };
  const sides = Math.sin(crank) > 0 ? [-1, 1] : [1, -1];
  for (const side of sides) {
    const p = legPose(side, crank, GRANDMA_HIP, 8);
    // Her skirt covers the thighs: only a seam shows on the stockings.
    leg(kit, side, p, colors, () => undefined);
    next(kit).line(p.kneeX, p.kneeY + 4, p.ankleX + side * 1.5, p.ankleY - 2, kit.hair);
  }
  ctx.save();
  ctx.translate(Math.sin(crank) * 1.2, 0);
  ctx.rotate(Math.sin(crank) * 0.01);
  skirt(kit, crank);
  basket(kit);
  cardigan(kit, leopard);
  for (const side of [-1, 1]) grandmaArm(kit, side, leopard ? LEOPARD : CARDIGAN);
  scarf(kit, crank);
  if (outfits & OUTFIT.flowerHelmet) flowerHelmet(kit);
  else grandmaHead(kit);
  baguette(kit);
  ctx.restore();
}

/** A pleated skirt over the saddle, its hem swaying with her legs. */
function skirt(kit: Kit, crank: number): void {
  const sway = Math.sin(crank) * 1.6;
  const hem = [
    27 + sway,
    -86,
    14 + sway * 0.6,
    -82.5,
    0,
    -84,
    -14 + sway * 0.6,
    -82.5,
    -27 + sway,
    -86,
  ];
  const pts = [-16, -110, 16, -110, 22, -98, ...hem, -22, -98];
  const path = soft(kit, pts, SKIRT, { shade: 8 });
  kit.ctx.save();
  kit.ctx.clip(path);
  for (const px of [-15, -7.5, 0, 7.5, 15])
    next(kit).line(px * 0.55, -109, px * 1.5 + sway * 0.5, -83, kit.hair);
  kit.ctx.restore();
}

/** The wicker basket on the rack, behind her: nearer to us than she is. */
function basket(kit: Kit): void {
  const pts = [-15, -96, 15, -96, 13, -73, -13, -73];
  const path = soft(kit, pts, WICKER, { wash: true, style: kit.s });
  const ctx = kit.ctx;
  ctx.save();
  ctx.clip(path);
  next(kit).hatch(-15, -96, 30, 23, 3.4, 0.8, kit.hair);
  next(kit).hatch(-15, -96, 30, 23, 3.4, -0.8, kit.hair);
  ctx.restore();
  next(kit).curve([-15.5, -96, 0, -97.5, 15.5, -96], false, {
    ...kit.s,
    width: (kit.s.width ?? 1) * 1.3,
  });
  // A bunch of tulips peeking out on the right.
  for (let i = 0; i < 3; i++) {
    const x = 6 + i * 3.4;
    next(kit).line(x - 0.6, -96, x, -103 - i * 1.4, { ...kit.hair, color: MUDGUARD });
    soft(
      kit,
      [x - 1.8, -103 - i * 1.4, x, -107 - i * 1.4, x + 1.8, -103 - i * 1.4, x, -101.5 - i * 1.4],
      TULIPS[i],
      {
        wash: false,
        style: kit.hair,
      },
    );
  }
}

/** The cardigan on her upright back, knitted, with a ribbed hem. */
function cardigan(kit: Kit, leopard: boolean): void {
  const { ctx, hair } = kit;
  const back = [
    -16, -108, -19, -126, -20.5, -143, -13, -153, 0, -155, 13, -153, 20.5, -143, 19, -126, 16, -108,
  ];
  const path = soft(kit, back, leopard ? LEOPARD : CARDIGAN, { shade: 8 });
  ctx.save();
  ctx.clip(path);
  for (let row = -148; row < -116; row += 6.5)
    for (let col = -16 + (Math.round(row / 6.5) % 2) * 3.2; col < 17; col += 6.4) {
      // Leopard spots, or a little knit pattern of v's.
      if (leopard) next(kit).disc(col, row, 1.7, 1.3, { ...hair, color: SPOT }, SPOT);
      else next(kit).poly([col - 1.4, row - 1.4, col, row + 1, col + 1.4, row - 1.4], false, hair);
    }
  ctx.restore();
  // Ribbed hem band.
  soft(kit, [-16.5, -116, 16.5, -116, 16, -108, -16, -108], leopard ? LEOPARD : PATCH, {
    style: kit.thin,
  });
  for (let x = -14; x <= 14; x += 2.8) next(kit).line(x, -115, x, -109, hair);
}

/** Upright arms reaching forward to the grips, a patch on each elbow. */
function grandmaArm(kit: Kit, side: number, sleeve: string): void {
  soft(
    kit,
    [
      side * 13,
      -152,
      side * 21.5,
      -146,
      side * 27,
      -128,
      side * 28,
      -118,
      side * 23,
      -117,
      side * 20,
      -132,
      side * 15,
      -140,
    ],
    sleeve,
    {
      shade: side > 0 ? 21 : -18,
    },
  );
  next(kit).disc(side * 25, -128, 2.6, 3.6, kit.thin, PATCH);
  next(kit).disc(side * 27.5, -114.5, 3.2, 2.8, kit.thin, SKIN);
}

/** Head: grey hair with its bun and hairpin, the glasses' arms over the ears. */
function grandmaHead(kit: Kit): void {
  const { thin, hair } = kit;
  soft(kit, [-4.5, -154, 4.5, -154, 4, -158, -4, -158], SKIN, { style: thin });
  for (const side of [-1, 1]) next(kit).disc(side * 10, -164, 1.9, 2.9, thin, SKIN);
  const head = [-10.5, -159, -11, -170, -5, -176.5, 5, -176.5, 11, -170, 10.5, -159, 0, -157];
  const path = soft(kit, head, HAIR, { shade: 3, shadeGap: 2.6 });
  // Combed strands toward the bun.
  kit.ctx.save();
  kit.ctx.clip(path);
  for (const x of [-7, -3.5, 0, 3.5, 7])
    next(kit).curve([x * 1.1, -159, x * 0.8, -166, x * 0.3, -174], false, hair);
  kit.ctx.restore();
  soft(kit, [-6.5, -175, -6, -181.5, 0, -184, 6, -181.5, 6.5, -175, 0, -173.5], HAIR, {
    style: thin,
    shade: 2,
  });
  next(kit).ellipse(0, -178.5, 3, 2.6, hair);
  next(kit).line(-8.5, -183, 7.5, -173, { ...thin, color: INK, width: (thin.width ?? 1) * 1.3 });
  next(kit).line(-10.5, -165, -6.5, -161, hair);
  next(kit).line(10.5, -165, 6.5, -161, hair);
}

/** Her helmet, with a flower on it: the bun is tucked underneath. */
function flowerHelmet(kit: Kit): void {
  const { thin } = kit;
  soft(kit, [-4.5, -154, 4.5, -154, 4, -158, -4, -158], SKIN, { style: thin });
  soft(kit, [-10.5, -159, -11, -168, 0, -172, 11, -168, 10.5, -159, 0, -157], HAIR, {
    style: thin,
  });
  soft(kit, [-15, -162, -14, -173, -6, -180, 6, -180, 14, -173, 15, -162, 0, -165], '#f4f1ea', {
    shade: 6,
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    next(kit).disc(6 + Math.cos(a) * 3.6, -175 + Math.sin(a) * 3.6, 2.4, 2.4, thin, '#e9a3ad');
  }
  next(kit).disc(6, -175, 1.9, 1.9, thin, BANANA);
}

/** A red scarf knotted at the neck, its tail flapping back in the wind (once per turn). */
function scarf(kit: Kit, crank: number): void {
  const pts: number[] = [];
  const len = 9;
  for (let i = 0; i <= len; i++) {
    const t = i / len;
    const wave = Math.sin(crank - i * 0.9) * 5 * t;
    pts.push(8 + t * 31, -152 + t * 9 + wave);
  }
  const outline: number[] = [];
  for (let i = 0; i <= len; i++)
    outline.push(pts[i * 2], pts[i * 2 + 1] - 3.4 * (1 - i / (len * 1.6)));
  for (let i = len; i >= 0; i--)
    outline.push(pts[i * 2], pts[i * 2 + 1] + 3.4 * (1 - i / (len * 1.6)));
  soft(kit, outline, SCARF, { style: kit.thin });
  // Fringe at the tail end.
  const tx = pts[len * 2];
  const ty = pts[len * 2 + 1];
  for (const dy of [-2, 0, 2]) next(kit).line(tx, ty + dy, tx + 3, ty + dy + 1, kit.hair);
  soft(kit, [-10, -157, 10, -157, 9.5, -150, -9.5, -150], SCARF, { style: kit.thin, shade: 3 });
}

/** The baguette sticking out of the basket, over her left shoulder. */
function baguette(kit: Kit): void {
  const pts = [-5, -94, -29, -152, -22.5, -155, 1.5, -96];
  soft(kit, pts, BREAD, { style: kit.thin, shade: -12 });
  for (const t of [0.3, 0.5, 0.7]) {
    const bx = -2 + -24 * t;
    const by = -95 + -58 * t;
    next(kit).line(bx - 2.6, by + 1.6, bx + 2.6, by - 2.4, kit.hair);
  }
}
