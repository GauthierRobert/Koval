/**
 * The two riders seen from behind, in hand-drawn ink. Drawn in centimetres around the rear
 * wheel's contact point, y up negative: about 1.7 m tall. The rider wears a helmet, a jersey
 * with pockets and a number; grandma a cardigan, a red scarf and her basket with the baguette.
 *
 * Like the scenery they are baked onto the sprite sheet, not drawn every frame: one image
 * per pedal position (16 per turn) and size level, copied and leaned into the bends. The pen
 * changes hand every quarter turn, so the line boils with the pedalling at no extra image.
 * Only the rocket flames are drawn live.
 */
import { Atlas, Slot } from './sketch-atlas';
import { Ctx, GRAPHITE, INK, PAPER, Pen, StrokeStyle } from './sketch-ink';
import { face, flames } from './sketch-rockets';
import { BOIL_VARIANTS } from './sketch-sprites';

const SCARF = '#c2412d';
const BREAD = '#e2b56a';
const BANANA = '#f0c419';
const WICKER = '#c79a5b';
const SKIN = '#edc3a4';
const CARDIGAN = '#b3a1d8';
const SKIRT = '#7f9ac4';
const HAIR = '#cfcac4';
const HELMET = '#f2c230';
const DOTS = '#d8452f';
const LIGHT = '#d8452f';
const GOLD = '#e0b23a';
const LEOPARD = '#dcae62';
const SPOT = '#6b4a2a';

/** Grandma's outfits, as bits of `RiderLook.outfits`. */
export const OUTFIT = { flowerHelmet: 1, leopardCardigan: 2, goldenBike: 4 } as const;

const PHASES = 16;
/** What a baked rider covers, in centimetres: left, top, right, bottom. */
const BOX = [-48, -186, 62, 14] as const;
/** The player's own size is baked within this of exact; smaller sizes go down by √2. */
const ANCHOR_STEP = 1.06;

export interface RiderLook {
  grandma: boolean;
  /** Pedal angle, radians. */
  crank: number;
  /** Seconds, for the flames. */
  time: number;
  /** Grandma's rockets are lit. */
  boosting?: boolean;
  /** Sideways lean into bends, radians. */
  lean?: number;
  /** Boil frame while the ride is stopped; null when riding (the pedalling boils the line). */
  boil: number | null;
  /** Grandma's outfits unlocked with cookies: a sum of `OUTFIT` bits. */
  outfits?: number;
  /** A see-through rider: your ghost. */
  ghost?: boolean;
  /** Seen from the front: the face shows. */
  front?: boolean;
}

export class RiderStamps {
  private anchor = 100;
  private readonly shown = new Map<string, Slot>();

  constructor(
    private readonly atlas: Atlas,
    private readonly dpr: number,
  ) {}

  /** The player's size on screen, px per metre: riders are baked at that size and below. */
  setAnchor(pxPerM: number): void {
    if (pxPerM > 0)
      this.anchor = ANCHOR_STEP ** Math.ceil(Math.log(pxPerM) / Math.log(ANCHOR_STEP));
  }

  /** A rider seen from behind, rear wheel on the ground at (x, y), `pxPerM` px per metre. */
  draw(ctx: Ctx, x: number, y: number, pxPerM: number, look: RiderLook): void {
    if (pxPerM < 1) return;
    const level = Math.max(0, Math.floor(Math.log(this.anchor / pxPerM) / Math.log(Math.SQRT2)));
    const baked = this.anchor / Math.SQRT2 ** level;
    const turn = look.crank / (Math.PI * 2);
    const phase = (((Math.floor(turn * PHASES) % PHASES) + PHASES) % PHASES) | 0;
    const variant = look.boil ?? (phase >> 2) % BOIL_VARIANTS;
    const outfits = look.grandma ? (look.outfits ?? 0) : 0;
    const who = (look.grandma ? `g${outfits}` : 'r') + (look.front ? 'f' : '');
    const key = `r|${who}|${Math.round(baked * 10)}|${phase}|${variant}`;
    // Between baking frames a pedal position not drawn yet borrows the last one shown.
    const slot =
      this.atlas.get(key) ??
      (this.atlas.open ? undefined : this.shown.get(who)) ??
      this.bake(key, look.grandma, baked, phase, variant, outfits, !!look.front);
    if (slot) this.shown.set(who, slot);
    const k = pxPerM / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(look.lean ?? 0);
    ctx.scale(k, k);
    if (look.ghost) ctx.globalAlpha *= 0.38;
    if (slot)
      ctx.drawImage(
        this.atlas.canvas,
        slot.x,
        slot.y,
        slot.w,
        slot.h,
        BOX[0],
        BOX[1],
        BOX[2] - BOX[0],
        BOX[3] - BOX[1],
      );
    // The rockets hang either side of the rear wheel, facing us: over the drawing.
    if (look.boosting) flames(ctx, look.time);
    ctx.restore();
  }

  private bake(
    key: string,
    grandma: boolean,
    pxPerM: number,
    phase: number,
    variant: number,
    outfits: number,
    front: boolean,
  ) {
    const k = (pxPerM / 100) * this.dpr;
    const w = Math.max(1, Math.ceil((BOX[2] - BOX[0]) * k));
    const h = Math.max(1, Math.ceil((BOX[3] - BOX[1]) * k));
    return this.atlas.add(key, w, h, (ctx) => {
      ctx.transform(k, 0, 0, k, -BOX[0] * k, -BOX[1] * k);
      const crank = (phase / PHASES) * Math.PI * 2;
      paintRider(ctx, pxPerM / 100, grandma, crank, variant, outfits);
      if (front) face(ctx, Math.sin(crank) * 1.6, grandma);
    });
  }
}

/** One rider, in a context already scaled to centimetres; `k` is screen px per cm. */
function paintRider(
  ctx: Ctx,
  k: number,
  grandma: boolean,
  crank: number,
  boil: number,
  outfits: number,
): void {
  const lw = Math.max(1, Math.min(2.6, 2.4 * k)) / k;
  const pen = new Pen(ctx, (grandma ? 7 : 3) * 9973 + boil * 31);
  const s: StrokeStyle = { width: lw, rough: 0.6 };
  const thin: StrokeStyle = { width: lw * 0.55, double: false, rough: 0.4 };
  castShadow(pen, lw, k);
  bike(pen, s, thin, grandma, (outfits & OUTFIT.goldenBike) !== 0);
  legs(pen, s, grandma, crank);
  // The body rocks a little with each pedal stroke; the scarf waves once per turn.
  ctx.translate(Math.sin(crank) * 1.6, 0);
  if (grandma) grandmaBody(ctx, pen, s, thin, crank / 9, outfits);
  else riderBody(ctx, pen, s, thin);
}

function castShadow(pen: Pen, lw: number, k: number): void {
  const shadow = new Path2D();
  shadow.ellipse(16, 3, 36, 7, 0, 0, Math.PI * 2);
  pen.hatch(-22, -5, 76, 16, 3.2 / k, -0.3, { width: lw * 0.5, color: GRAPHITE }, shadow);
}

/** Rear wheel edge-on, stays, cassette and derailleur, and the bar drops either side. */
function bike(
  pen: Pen,
  s: StrokeStyle,
  thin: StrokeStyle,
  grandma: boolean,
  golden: boolean,
): void {
  // A golden bike shows in its stays and its bars.
  const frame: StrokeStyle = golden ? { ...s, color: GOLD } : thin;
  const bars: StrokeStyle = golden ? { ...s, color: GOLD, width: s.width! * 1.3 } : s;
  pen.disc(0, -34, 3.4, 34, s, INK);
  pen.line(0, -64, 0, -4, { ...thin, color: PAPER });
  pen.shape([-4, -37, 4, -37, 4, -31, -4, -31], thin, INK);
  pen.shape([5, -33, 11, -31, 10, -22, 6, -24], thin);
  for (const side of [-1, 1]) pen.line(side * 4, -36, side * 3, -88, frame);
  if (grandma) {
    // Mudguard and a rack: her basket sits on it.
    pen.line(-5, -70, 5, -70, s);
  }
  // Rear light.
  pen.disc(0, -66, 2.2, 2.2, thin, LIGHT);
  for (const side of [-1, 1]) {
    pen.poly([side * 21, -112, side * 26, -108, side * 25, -100, side * 21, -98], false, bars);
  }
}

function legs(pen: Pen, s: StrokeStyle, grandma: boolean, crank: number): void {
  const lift = Math.sin(crank) * 14;
  const skin = grandma ? PAPER : SKIN;
  for (const side of [-1, 1]) {
    const footY = -32 + side * lift;
    const kneeY = (-92 + footY) / 2 - 8;
    const kneeX = side * 17;
    // Thigh, then calf with its bulge, then the shoe.
    pen.shape(
      [side * 4, -94, side * 15, -96, kneeX + side * 4, kneeY, kneeX - side * 5, kneeY + 3],
      s,
      skin,
    );
    pen.shape(
      [
        kneeX - side * 5,
        kneeY + 3,
        kneeX + side * 4,
        kneeY,
        kneeX + side * 3,
        (kneeY + footY) / 2,
        side * 15,
        footY,
        side * 10,
        footY,
      ],
      s,
      skin,
    );
    // White socks for the racer, sensible shoes for grandma.
    if (!grandma)
      pen.shape(
        [side * 10, footY - 7, side * 15, footY - 7, side * 15, footY, side * 10, footY],
        { ...s, width: s.width! * 0.6 },
        PAPER,
      );
    pen.shape(
      [side * 8, footY + 1, side * 17, footY - 1, side * 16, footY + 6, side * 9, footY + 6],
      s,
      grandma ? '#6b4a3a' : INK,
    );
    if (grandma) {
      // Stockings: a seam up the back of the calf.
      pen.line(kneeX, kneeY + 4, side * 13, footY - 2, { width: s.width! * 0.45, double: false });
    }
  }
}

function riderBody(ctx: Ctx, pen: Pen, s: StrokeStyle, thin: StrokeStyle): void {
  // Black shorts.
  pen.shape([-16, -104, 16, -104, 18, -90, 3, -88, -3, -88, -18, -90], s, INK);
  // Jersey, leaning forward: a short trapezoid seen from behind.
  const back = [-15, -102, -23, -138, -10, -146, 10, -146, 23, -138, 15, -102];
  pen.shape(back, s);
  const clip = new Path2D('M-15 -102 L-23 -138 L-10 -146 L10 -146 L23 -138 L15 -102 Z');
  ctx.save();
  ctx.clip(clip);
  // The polka-dot jersey of the best climber, and a hatched shade on the right.
  ctx.fillStyle = DOTS;
  for (let row = 0; row < 6; row++)
    for (let col = -3; col <= 3; col++) {
      ctx.beginPath();
      ctx.arc(col * 7 + (row % 2) * 3.5, -142 + row * 7, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  ctx.restore();
  pen.hatch(8, -146, 18, 46, 3.2 * s.width!, 1.1, { width: s.width! * 0.4 }, clip);
  // Pockets, a banana in the middle one, the race number above.
  ctx.beginPath();
  ctx.ellipse(-1, -116, 3, 9, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = BANANA;
  ctx.fill();
  pen.ellipse(-1, -116, 3, 9, thin);
  pen.line(-15, -108, 15, -108, thin);
  pen.line(-5, -108, -5, -102, thin);
  pen.line(5, -108, 5, -102, thin);
  pen.shape([-9, -128, 9, -128, 9, -118, -9, -118], thin);
  ctx.font = '800 8px Inter, sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('42', 0, -122.5);
  arms(pen, s, SKIN);
  // Neck and helmet with vents and strap.
  pen.shape([-5, -146, 5, -146, 4, -150, -4, -150], thin, SKIN);
  pen.disc(0, -155, 10, 10, s, HAIR);
  pen.painted([-15, -152, -14, -163, -6, -170, 6, -170, 14, -163, 15, -152, 0, -156], s, HELMET);
  for (const vx of [-7, 0, 7])
    pen.shape([vx - 1.5, -165, vx + 1.5, -165, vx + 1, -158, vx - 1, -158], thin, INK);
  pen.line(-12, -151, -7, -142, thin);
  pen.line(12, -151, 7, -142, thin);
}

function grandmaBody(
  ctx: Ctx,
  pen: Pen,
  s: StrokeStyle,
  thin: StrokeStyle,
  time: number,
  outfits: number,
): void {
  const leopard = (outfits & OUTFIT.leopardCardigan) !== 0;
  const cardigan = leopard ? LEOPARD : CARDIGAN;
  // Wicker basket on the rack, the baguette sticking out.
  ctx.beginPath();
  ctx.moveTo(-6, -80);
  ctx.lineTo(-30, -150);
  ctx.lineTo(-22, -153);
  ctx.lineTo(2, -82);
  ctx.closePath();
  ctx.fillStyle = BREAD;
  ctx.fill();
  pen.poly([-6, -80, -30, -150, -22, -153, 2, -82], true, thin);
  for (const t of [0.3, 0.5, 0.7]) {
    const bx = -6 + (-26 + 6) * t;
    const by = -80 + (-151 + 80) * t;
    pen.line(bx - 3, by + 2, bx + 3, by - 3, thin);
  }
  const basket = [-15, -92, 15, -92, 12, -70, -12, -70];
  pen.shape(basket, s, WICKER);
  const weave = new Path2D('M-15 -92 L15 -92 L12 -70 L-12 -70 Z');
  pen.hatch(-15, -92, 30, 22, 3.4, 0.8, thin, weave);
  pen.hatch(-15, -92, 30, 22, 3.4, -0.8, thin, weave);
  // Pleated skirt.
  pen.painted([-15, -108, 15, -108, 24, -84, -24, -84], s, SKIRT);
  for (const px of [-12, -4, 4, 12]) pen.line(px * 0.7, -107, px * 1.1, -85, thin);
  // Cardigan, a little knit pattern of v's.
  const back = [-15, -104, -23, -138, -10, -147, 10, -147, 23, -138, 15, -104];
  pen.painted(back, s, cardigan);
  for (let row = -132; row < -108; row += 7)
    for (let col = -12 + ((row / 7) % 2) * 3; col < 13; col += 7) {
      // Leopard spots, or a little knit pattern of v's.
      if (leopard) pen.disc(col, row, 1.8, 1.4, { ...thin, color: SPOT }, SPOT);
      else
        pen.poly([col - 1.5, row - 1.5, col, row + 1, col + 1.5, row - 1.5], false, {
          ...thin,
          width: thin.width! * 0.8,
        });
    }
  const clip = new Path2D('M-15 -104 L-23 -138 L-10 -147 L10 -147 L23 -138 L15 -104 Z');
  pen.hatch(9, -147, 16, 44, 3.6 * s.width!, 1.1, { width: s.width! * 0.4 }, clip);
  arms(pen, s, cardigan);
  scarf(ctx, pen, thin, time);
  if (outfits & OUTFIT.flowerHelmet) return flowerHelmet(pen, s, thin);
  // Head: grey bun with its hairpin, glasses' arms over the ears.
  pen.disc(0, -156, 10.5, 11, s, HAIR);
  pen.hatch(-10, -167, 21, 12, 2.6, 0.5, thin, new Path2D('M-10 -158 A10.5 11 0 0 1 10 -158 Z'));
  pen.disc(0, -170, 7, 6, s, HAIR);
  pen.ellipse(0, -170, 3.5, 3, thin);
  pen.line(-9, -176, 8, -165, { ...thin, color: INK, width: thin.width! * 1.4 });
  pen.line(-11, -155, -6, -151, thin);
  pen.line(11, -155, 6, -151, thin);
}

/** Her helmet, with a flower on it: the bun is tucked underneath. */
function flowerHelmet(pen: Pen, s: StrokeStyle, thin: StrokeStyle): void {
  pen.disc(0, -155, 10, 10, s, HAIR);
  pen.painted([-15, -152, -14, -163, -6, -170, 6, -170, 14, -163, 15, -152, 0, -156], s, '#f4f1ea');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    pen.disc(6 + Math.cos(a) * 4, -166 + Math.sin(a) * 4, 2.6, 2.6, thin, '#e9a3ad');
  }
  pen.disc(6, -166, 2, 2, thin, BANANA);
}

/** Arms from the shoulders to the hands on the drops, elbows out. */
function arms(pen: Pen, s: StrokeStyle, sleeve: string): void {
  for (const side of [-1, 1]) {
    pen.shape([side * 18, -140, side * 24, -137, side * 30, -118, side * 25, -117], s, sleeve);
    pen.shape([side * 25, -117, side * 30, -118, side * 26, -104, side * 22, -105], s, sleeve);
    pen.disc(side * 24, -103, 3.5, 3, s, SKIN);
  }
}

/** A red scarf knotted at the neck, its tail flapping back in the wind. */
function scarf(ctx: Ctx, pen: Pen, thin: StrokeStyle, time: number): void {
  const pts: number[] = [];
  const len = 9;
  for (let i = 0; i <= len; i++) {
    const t = i / len;
    const wave = Math.sin(time * 9 - i * 0.9) * 5 * t;
    pts.push(6 + t * 32, -144 + t * 10 + wave);
  }
  const outline: number[] = [];
  for (let i = 0; i <= len; i++)
    outline.push(pts[i * 2], pts[i * 2 + 1] - 3.5 * (1 - i / (len * 1.6)));
  for (let i = len; i >= 0; i--)
    outline.push(pts[i * 2], pts[i * 2 + 1] + 3.5 * (1 - i / (len * 1.6)));
  ctx.beginPath();
  ctx.moveTo(outline[0], outline[1]);
  for (let i = 2; i < outline.length; i += 2) ctx.lineTo(outline[i], outline[i + 1]);
  ctx.closePath();
  ctx.fillStyle = SCARF;
  ctx.fill();
  pen.poly(outline, true, thin);
  pen.shape([-10, -149, 10, -149, 9, -142, -9, -142], thin, SCARF);
}
