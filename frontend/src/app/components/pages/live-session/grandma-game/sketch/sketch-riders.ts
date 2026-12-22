/**
 * The two riders on screen (their drawing is in sketch-rider-art). Like the scenery they are
 * baked onto the sprite sheet, not drawn every frame: one image per pedal position (16 per
 * turn) and size level, copied and leaned into the bends. Riding, the line holds one tracing
 * (only the legs move); stopped, it boils with the rest of the picture. Only the rocket
 * flames are drawn live.
 */
import { Atlas, Slot } from './sketch-atlas';
import { Ctx } from './sketch-ink';
import type { Light } from './sketch-looks';
import { RiderPose, paintRider, shadowFor } from './sketch-rider-art';
import { resolutionTag, tintBaked } from './sketch-sprites';
import { flames } from './sketch-rockets';

export { OUTFIT } from './sketch-rider-art';
export type { RiderPose } from './sketch-rider-art';

const PHASES = 16;
/** What a baked rider covers, in centimetres: left, top, right, bottom. */
const BOX = [-48, -186, 62, 14] as const;
/** The player's own size is baked within this of exact; smaller sizes go down by √2. */
const ANCHOR_STEP = 1.06;
/** Pedal positions baked ahead of the one shown, on a baking frame. */
const AHEAD = 3;
const BAKES_PER_FRAME = 6;
/** Pedal positions inked on a baking frame after the picture changed size, until all are. */
const KEPT_PER_FRAME = 3;
/** How far the bike rocks either way under a rider standing on the pedals, radians. */
const STANDING_ROCK = 0.055;
/** Share of the way to the smaller size past which it is laid over the drawing. */
const BLEND_FROM = 0.55;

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
  /** Grandma's outfits unlocked over the kilometres: a sum of `OUTFIT` bits. */
  outfits?: number;
  /** A see-through rider: your ghost. */
  ghost?: boolean;
  /** Seated, standing on the pedals up a steep climb, or tucked low down a fast descent. */
  pose?: RiderPose;
}

/** One pedal position of one rider at the player's size, and its name on the sheet. */
interface Pose {
  grandma: boolean;
  phase: number;
  outfits: number;
  key: string;
}

export class RiderStamps {
  private anchor = 100;
  /** The drawing last shown of each rider, by its name on the sheet. */
  private readonly shown = new Map<string, string>();
  private bakedThisFrame = 0;
  private light: Light | null = null;
  private res: string;
  private tag = '';
  private outfits = 0;
  /** Every pedal position at the player's size: asked for on each frame, so a tidy-up keeps them. */
  private kept: Pose[] = [];
  /**
   * The same positions at the size before the picture last changed: they stand in, pedalling
   * on, while those of the new size are inked a few at a time.
   */
  private readonly before = new Map<string, string>();

  constructor(
    private readonly atlas: Atlas,
    private dpr: number,
  ) {
    this.res = resolutionTag(dpr);
  }

  /** The player's size on screen, px per metre: riders are baked at that size and below. */
  setAnchor(pxPerM: number): void {
    if (!(pxPerM > 0)) return;
    const anchor = ANCHOR_STEP ** Math.ceil(Math.log(pxPerM) / Math.log(ANCHOR_STEP));
    if (anchor === this.anchor) return;
    this.remember();
    this.anchor = anchor;
    this.kept = this.poses();
  }

  /** Another sharpness (device px per CSS px): riders are inked for it from now on. */
  setResolution(dpr: number): void {
    const res = resolutionTag(dpr) + (this.tag ? `~${this.tag}` : '');
    if (res === this.res) return;
    this.remember();
    this.dpr = dpr;
    this.res = res;
    this.kept = this.poses();
  }

  /**
   * The light riders are baked in, named by `tag`: a new one is inked as the riders are
   * drawn, the light before standing in meanwhile (see `SpriteCache.setLight`).
   */
  setLight(light: Light, tag = ''): void {
    this.light = light;
    const res = resolutionTag(this.dpr) + (tag ? `~${tag}` : '');
    if (res === this.res) return;
    this.remember();
    this.res = res;
    this.tag = tag;
    this.kept = this.poses();
  }

  /** Call once per frame. */
  beginFrame(): void {
    this.bakedThisFrame = 0;
    // Coasting or stopped, the riders hold one pose for a long time: the others must not be
    // let go meanwhile, or the legs would stutter when the pedals turn again. Those missing
    // (the picture changed size) are inked a few per baking frame.
    let asked = 0;
    for (const p of this.kept) {
      if (this.atlas.get(p.key) || this.atlas.awaits(p.key)) continue;
      if (!this.atlas.open || asked >= KEPT_PER_FRAME) continue;
      asked++;
      this.bake(p.key, p.grandma, this.anchor, p.phase, 0, p.outfits);
    }
  }

  /** Bakes every pedal position of both riders at the player's size (while loading). */
  prewarm(outfits: number): void {
    this.outfits = outfits;
    this.kept = this.poses();
    for (const p of this.kept) this.slot(p.grandma, 0, p.phase, 0, p.outfits, true);
  }

  private poses(): Pose[] {
    const out: Pose[] = [];
    for (const grandma of [false, true])
      for (let phase = 0; phase < PHASES; phase++) {
        const outfits = grandma ? this.outfits : 0;
        out.push({ grandma, phase, outfits, key: this.key(grandma, 0, phase, 0, outfits) });
      }
    return out;
  }

  /** The positions kept so far become the stand-ins (see `before`). */
  private remember(): void {
    for (const p of this.kept)
      if (this.atlas.get(p.key)) this.before.set(`${p.grandma}|${p.phase}`, p.key);
  }

  /** A rider seen from behind, rear wheel on the ground at (x, y), `pxPerM` px per metre. */
  draw(ctx: Ctx, x: number, y: number, pxPerM: number, look: RiderLook): void {
    if (pxPerM < 1) return;
    const exact = Math.max(0, Math.log(this.anchor / pxPerM) / Math.log(Math.SQRT2));
    const level = Math.floor(exact);
    const turn = look.crank / (Math.PI * 2);
    const phase = (((Math.floor(turn * PHASES) % PHASES) + PHASES) % PHASES) | 0;
    // Riding, the line holds still: a drawing re-traced as its legs turn reads as jitter.
    const variant = look.boil ?? 0;
    const outfits = look.grandma ? (look.outfits ?? 0) : 0;
    const pose = look.pose ?? 'seated';
    const who = (look.grandma ? `g${outfits}` : 'r') + pose;
    // A pedal position not on the sheet yet is asked for (it is there from the next frame)
    // and borrows the same one at the size before, or else the last one shown, meanwhile.
    const key = this.key(look.grandma, level, phase, variant, outfits, pose);
    let slot = this.slot(look.grandma, level, phase, variant, outfits, this.atlas.open, pose);
    if (slot) this.shown.set(who, key);
    else {
      // Another pose not inked yet: the seated one meanwhile, then the last one shown.
      const seated =
        pose === 'seated' ? null : this.slot(look.grandma, level, phase, variant, outfits, false);
      const old = this.before.get(`${look.grandma}|${phase}`);
      const last =
        this.shown.get(who) ?? this.shown.get(look.grandma ? `g${outfits}seated` : 'rseated');
      slot = seated;
      if (!slot) slot = (old && this.atlas.get(old)) || (last && this.atlas.get(last)) || null;
    }
    // The next pedal positions, and the smaller size when the rider is shrinking toward it.
    for (let i = 1; i <= AHEAD; i++)
      this.slot(look.grandma, level, (phase + i) % PHASES, variant, outfits, this.mayBake(), pose);
    const frac = exact - level;
    if (frac > 0.3)
      this.slot(look.grandma, level + 1, phase, variant, outfits, this.mayBake(), pose);
    const over =
      frac > BLEND_FROM
        ? this.slot(look.grandma, level + 1, phase, variant, outfits, false, pose)
        : null;
    const k = pxPerM / 100;
    ctx.save();
    ctx.translate(x, y);
    // Standing on the pedals, the bike rocks from side to side under the rider.
    const rock = pose === 'standing' ? Math.sin(look.crank) * STANDING_ROCK : 0;
    ctx.rotate((look.lean ?? 0) + rock);
    ctx.scale(k, k);
    if (look.ghost) ctx.globalAlpha *= 0.38;
    const copy = (from: Slot) =>
      ctx.drawImage(
        from.sheet,
        from.x,
        from.y,
        from.w,
        from.h,
        BOX[0],
        BOX[1],
        BOX[2] - BOX[0],
        BOX[3] - BOX[1],
      );
    if (slot) copy(slot);
    if (over && over !== slot) {
      // Near the next smaller size, it is laid over: the change of size does not show.
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * ((frac - BLEND_FROM) / (1 - BLEND_FROM));
      copy(over);
      ctx.globalAlpha = alpha;
    }
    // The rockets hang either side of the rear wheel, facing us: over the drawing.
    if (look.boosting) flames(ctx, look.time);
    ctx.restore();
  }

  private mayBake(): boolean {
    return this.atlas.eager || (this.atlas.open && this.bakedThisFrame < BAKES_PER_FRAME);
  }

  private key(
    grandma: boolean,
    level: number,
    phase: number,
    variant: number,
    outfits: number,
    pose: RiderPose = 'seated',
  ) {
    const baked = this.anchor / Math.SQRT2 ** level;
    const who = (grandma ? `g${outfits}` : 'r') + (pose === 'seated' ? '' : pose);
    return `r${this.res}|${who}|${Math.round(baked * 10)}|${phase}|${variant}`;
  }

  /**
   * The baked image for one pose and size. Missing, it is asked for when `bake`: on the
   * sheet from the next frame (null until then), or at once while the sheet is `eager`.
   */
  private slot(
    grandma: boolean,
    level: number,
    phase: number,
    variant: number,
    outfits: number,
    bake: boolean,
    pose: RiderPose = 'seated',
  ): Slot | null {
    const key = this.key(grandma, level, phase, variant, outfits, pose);
    const found = this.atlas.get(key);
    if (found || !bake || this.atlas.awaits(key)) return found ?? null;
    this.bakedThisFrame++;
    const baked = this.anchor / Math.SQRT2 ** level;
    return this.bake(key, grandma, baked, phase, variant, outfits, pose);
  }

  private bake(
    key: string,
    grandma: boolean,
    pxPerM: number,
    phase: number,
    variant: number,
    outfits: number,
    pose: RiderPose = 'seated',
  ) {
    const k = (pxPerM / 100) * this.dpr;
    const w = Math.max(1, Math.ceil((BOX[2] - BOX[0]) * k));
    const h = Math.max(1, Math.ceil((BOX[3] - BOX[1]) * k));
    return this.atlas.add(key, w, h, (ctx) => {
      ctx.transform(k, 0, 0, k, -BOX[0] * k, -BOX[1] * k);
      const crank = (phase / PHASES) * Math.PI * 2;
      ctx.save();
      paintRider(ctx, pxPerM / 100, grandma, crank, variant, outfits, pose, shadowFor(this.light));
      ctx.restore();
      tintBaked(ctx, this.light, 'rider', [BOX[0], BOX[1], BOX[2] - BOX[0], BOX[3] - BOX[1]]);
    });
  }
}
