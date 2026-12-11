/**
 * Draws the sketch world in perspective with Canvas 2D: the road seen from behind the
 * riders, in pen, ink and watercolour. Sky and panorama are baked once, scenery and riders
 * sit on one sprite sheet; only the ground, the signs and the bubble are drawn live. Strips
 * are painted far to near, each one opaque, so a crest hides what is beyond it without
 * clipping. It keeps no motion of its own: a frame says where everything is.
 *
 * Line boil: what stays put on screen (sun, clouds, riders, bubble) is re-traced a few times
 * a second; the road and what stands along it hold one tracing while they scroll, and boil
 * only when the ride is stopped. A scrolling line that also re-traces itself reads as jerky.
 */
import { Atlas, atlasSide } from './sketch-atlas';
import { PANORAMA_W, bakePanorama, bakeSky } from './sketch-backdrop';
import { POLE_EVERY_M, Placed, ROAD_HALF_M, Terrain, firstAfter, terrainAt } from './sketch-course';
import { Actor, drawGrandmaMarks, drawWeather, eventActors } from './sketch-events';
import { Screen, drawGround, farGround } from './sketch-fields';
import {
  drawArch,
  drawBirds,
  drawBubble,
  drawSails,
  drawSignpost,
  drawSpeedStreaks,
} from './sketch-figures';
import {
  FENCE_GONE_M,
  GRASS_GONE_M,
  RoadPoint,
  VERGE_STEP_M,
  clipFor,
  drawCentreLine,
  drawCobbles,
  drawEdges,
  drawFencePost,
  drawFurrows,
  drawGrass,
  fadeOut,
  fenceAt,
  visibleRuns,
} from './sketch-ground';
import { Ctx, INK, Surface, context2d } from './sketch-ink';
import { LIGHTS, Light } from './sketch-looks';
import { Camera, Slice, focalPx, leanAt, placeOnRoad, projectRoad } from './sketch-projection';
import { RiderStamps } from './sketch-riders';
import { POLE_ARM, SpriteCache, spriteHeightM } from './sketch-sprites';
import { NEAREST_BACK_M, WorldView } from './sketch-world';

export interface SketchFrame extends WorldView {
  /** Tracing (0 to 2) of what stays put on screen, and of the road and what stands along it. */
  boil: number;
  worldBoil: number;
  /** Grandma's outfits (see `OUTFIT`). */
  outfits: number;
}

/** How much is drawn: a slow machine draws a shorter road with fewer trimmings. */
export interface Detail {
  drawM: number;
  /** Furrows, grass, fences, and the scenery far out in the fields. */
  extras: boolean;
}

const RIDER_LATERAL_M = 0.95;
const GHOST_LATERAL_M = 1.9;
/** Beyond this the ghost is a dot on the map, not a rider worth drawing. */
const GHOST_SHOWN_M = 160;
/** Nearer than this a drawing is right against the lens: it has left the picture. */
const NEAREST_DOODLE_M = 1.5;
/** Without extras, only what stands this close to the road is drawn. */
const LITE_LATERAL_M = 22;
/** Two wipes of a full sprite sheet closer than this: bake the near scenery coarser. */
const WIPE_TOO_SOON_MS = 5000;
const PANORAMA_H = 0.2;
/** The sky is baked for the lowest horizon any camera has. */
const SKY_H = 0.5;
const ARCH_COLOR = '#d8452f';
const BANNER_COLOR = '#2f7fb8';

export class SketchRenderer {
  private readonly ctx: Ctx;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private sky?: Surface;
  private panorama?: Surface;
  private panoramaFor: string | null = null;
  private light: Light = LIGHTS.day;
  private detail: Detail = { drawM: 1500, extras: true };
  private atlas = new Atlas(1024);
  private sprites = new SpriteCache(this.atlas, 1);
  private riders = new RiderStamps(this.atlas, 1);
  private wipes = 0;
  private warmed = '';
  private lastWipeAt = 0;
  /** The farther pole already drawn, to string the wires to the next one. */
  private lastPole: { d: number; arms: number[] } | null = null;

  constructor(readonly canvas: Surface) {
    const ctx = context2d(canvas, true);
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    if (!width || !height) return;
    const side = atlasSide(width, height, dpr);
    if (dpr !== this.dpr || side > this.atlas.side) {
      this.atlas = new Atlas(side);
      this.sprites = new SpriteCache(this.atlas, dpr);
      this.riders = new RiderStamps(this.atlas, dpr);
      this.wipes = 0;
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.sky = undefined;
    this.panoramaFor = null;
    this.riders.setAnchor(focalPx(width, height) / NEAREST_BACK_M);
  }

  setLight(light: Light): void {
    this.light = light;
    this.sky = undefined;
  }

  setDetail(detail: Detail): void {
    this.detail = detail;
  }

  /** Bake every drawing again (the lettering font has just arrived). */
  rebake(): void {
    this.atlas.wipe();
    this.wipes = this.atlas.wipes;
  }

  draw(f: SketchFrame): void {
    const { ctx, width: W, height: H, dpr } = this;
    if (!W || !H || !f.course.length) return;
    this.sky ??= bakeSky(W, H * SKY_H, dpr, this.light);
    if (this.panoramaFor !== f.course.id) {
      this.panorama = bakePanorama(H * PANORAMA_H, dpr, f.course.look);
      this.panoramaFor = f.course.id;
    }
    this.sprites.beginFrame();
    this.riders.beginFrame();
    // Every pedal position ready before the first frame (and after the sheet was wiped).
    const warmKey = () => `${f.course.id}|${this.atlas.wipes}|${f.outfits}|${this.width}`;
    if (this.warmed !== warmKey()) {
      this.riders.prewarm(f.outfits);
      // Read after: a sheet too small for all of them is not wiped again on every frame.
      this.warmed = warmKey();
    }
    const cam = this.camera(f);
    const slices = projectRoad(cam);
    const horizon = H * f.pose.horizon;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = farGround(f.course.look);
    ctx.fillRect(0, horizon - 2, W, H - horizon + 2);
    this.blitSky(this.sky, horizon);
    this.drawSky(f, horizon);
    this.drawRoad(f, slices, cam);
    drawSpeedStreaks(ctx, W, H, W / 2, horizon, f.time, streakIntensity(f));
    this.drawActors(f, cam);
    drawWeather(ctx, f, W, H, horizon);
    this.watchSheet();
  }

  /** A sheet that fills up again right after a wipe is too small for this much detail. */
  private watchSheet(): void {
    if (this.atlas.wipes === this.wipes) return;
    this.wipes = this.atlas.wipes;
    const now = performance.now();
    if (now - this.lastWipeAt < WIPE_TOO_SOON_MS) this.sprites.coarser();
    this.lastWipeAt = now;
  }

  private camera(f: SketchFrame): Camera {
    const { width, height } = this;
    const { course, riderD, camY, pose } = f;
    return { course, riderD, camY, pose, width, height, drawM: this.detail.drawM };
  }

  private drawSky(f: SketchFrame, horizon: number): void {
    const { ctx, width: W, height: H, light } = this;
    const { time, boil } = f;
    // A full turn of the road scrolls the whole panorama once: a loop closes on itself.
    const turn = -(f.heading / (Math.PI * 2)) * PANORAMA_W;
    const drift = ((turn % PANORAMA_W) + PANORAMA_W) % PANORAMA_W;
    const lift = horizon - H * 0.4;
    if (light.sun) {
      const sun = this.sprites.get('sun', Math.min(W, H) * 0.17, boil);
      if (sun) this.sprites.stamp(ctx, sun, W * light.sun.x, H * light.sun.y + lift);
    }
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < light.clouds; i++) {
      const span = W + 260;
      const px = 34 + ((i * 37) % 26);
      const x =
        ((((0.15 + i * 0.37) * W + time * (4 + i * 2) + drift * 0.25) % span) + span) % span;
      const st = this.sprites.get('cloud', px, boil);
      if (st)
        this.sprites.stamp(ctx, st, x - 130, H * (0.08 + ((i * 5) % 3) * 0.06) + px * 0.6 + lift);
    }
    drawBirds(ctx, W, H, time, drift);
    ctx.globalAlpha = 1;
    if (this.panorama) this.blitPanorama(this.panorama, drift, horizon);
  }

  /**
   * The sky and the hills are copied pixel for pixel, never stretched or set between two
   * pixels: a plain copy costs a tenth of a filtered one where no graphics card helps.
   */
  private blitSky(sky: Surface, horizon: number): void {
    const { ctx, dpr } = this;
    const rows = Math.min(sky.height, Math.round(horizon * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Hung from the horizon: the palest of the sky always meets the hills.
    ctx.drawImage(sky, 0, sky.height - rows, sky.width, rows, 0, 0, sky.width, rows);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private blitPanorama(pan: Surface, drift: number, horizon: number): void {
    const { ctx, dpr } = this;
    const wide = this.canvas.width;
    const y = Math.round(horizon * dpr) - pan.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let x = (Math.round(drift * dpr) % pan.width) - pan.width; x < wide; x += pan.width) {
      // Only the part on screen.
      const from = Math.max(0, -x);
      const span = Math.min(pan.width - from, wide - Math.max(0, x));
      if (span > 0)
        ctx.drawImage(pan, from, 0, span, pan.height, Math.max(0, x), y, span, pan.height);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private drawRoad(f: SketchFrame, slices: Slice[], cam: Camera): void {
    const { ctx, detail } = this;
    const look = f.course.look;
    const screen: Screen = {
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      drawM: detail.drawM,
    };
    // 1. The ground, far to near: each strip is opaque and hides what is beyond a crest.
    for (let i = slices.length - 1; i > 0; i--) {
      const far = slices[i];
      if (far.y < far.clip) drawGround(ctx, far, slices[i - 1], screen, look);
    }
    // 2. The lines on it, each in one piece from the horizon down.
    const runs = visibleRuns(slices);
    if (detail.extras && look.furrows) drawFurrows(ctx, runs, look);
    drawCobbles(ctx, cam, slices);
    drawEdges(ctx, runs, f.worldBoil);
    drawCentreLine(ctx, cam, slices, f.worldBoil);
    // 3. What stands on the ground, far to near, each where it really is on the road.
    const items = f.course.scenery;
    const camD = f.riderD - f.pose.back;
    const endD = slices[slices.length - 1]?.d ?? camD;
    this.lastPole = null;
    let prevPost: RoadPoint | null = null;
    let si = firstAfter(items, endD) - 1;
    const vergeFrom = Math.min(endD, camD + Math.max(GRASS_GONE_M, FENCE_GONE_M));
    for (
      let d = Math.floor(vergeFrom / VERGE_STEP_M) * VERGE_STEP_M;
      d > camD + 1;
      d -= VERGE_STEP_M
    ) {
      for (; si >= 0 && items[si].d >= d; si--) this.drawItem(f, items[si], cam, slices);
      if (!detail.extras) continue;
      const p = placeOnRoad(cam, d);
      const shown = p.y < clipFor(slices, d);
      const open = terrainAt(f.course, d) === Terrain.Open;
      if (shown && terrainAt(f.course, d) < Terrain.Rock) drawGrass(ctx, p, d, look);
      const post = shown && open && look.fence && fenceAt(d) ? p : null;
      if (post) drawFencePost(ctx, post, d, prevPost);
      prevPost = post;
    }
    for (; si >= 0 && items[si].d > camD + 1; si--) this.drawItem(f, items[si], cam, slices);
    ctx.globalAlpha = 1;
  }

  /** How much a drawing at depth `z` shows: hazier far away, fading in at the far end. */
  private hazeAt(z: number): number {
    const drawM = this.detail.drawM;
    return Math.max(0.35, 1 - z / drawM) * fadeOut(z, drawM * 0.85, drawM);
  }

  /**
   * Draws `paint` limited to what nearer ground leaves visible: a drawing behind a crest
   * shows its top above it, instead of popping up whole once its foot comes into view.
   */
  private behindCrest(footY: number, clip: number, paint: () => void): void {
    if (footY <= clip) return paint();
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, clip);
    ctx.clip();
    paint();
    ctx.restore();
  }

  /** A drawing standing by the road, or the start arch, or a climb's sign. */
  private drawItem(f: SketchFrame, p: Placed, cam: Camera, slices: Slice[]): void {
    const sl = placeOnRoad(cam, p.d);
    if (sl.z < NEAREST_DOODLE_M) return;
    const clip = clipFor(slices, p.d);
    const ctx = this.ctx;
    const haze = this.hazeAt(sl.z);
    if (haze <= 0.01) return;
    if (p.kind === 'pole') return this.drawPole(p, sl, clip, haze, f.worldBoil);
    if (p.kind === 'arch') {
      ctx.globalAlpha = haze;
      if (sl.z > 2)
        this.behindCrest(sl.y, clip, () =>
          drawArch(
            ctx,
            sl.x,
            sl.y,
            sl.s,
            ROAD_HALF_M + 0.4,
            p.label ?? '',
            ARCH_COLOR,
            f.worldBoil,
          ),
        );
      return;
    }
    if (p.kind === 'sign') {
      ctx.globalAlpha = haze * fadeOut(sl.z, 260, 320);
      if (sl.z > 3 && ctx.globalAlpha > 0.01)
        this.behindCrest(sl.y, clip, () =>
          drawSignpost(ctx, sl.x + p.lateral * sl.s, sl.y, sl.s, p.label ?? '', f.worldBoil),
        );
      return;
    }
    if (!this.detail.extras && Math.abs(p.lateral) > LITE_LATERAL_M && p.kind !== 'peak') return;
    const x = sl.x + p.lateral * sl.s;
    const px = sl.s * spriteHeightM(p.kind) * p.size;
    if (x + px < -50 || x - px > this.width + 50 || sl.y - px >= clip) return;
    // Fades in as it grows out of a speck; near, it passes out of the picture whole.
    const alpha = haze * Math.min(1, Math.max(0, (px - 4) / 8));
    if (alpha <= 0.01) return;
    const st = this.sprites.get(p.kind, px, f.worldBoil, p.color);
    if (!st) return;
    ctx.globalAlpha = alpha;
    this.behindCrest(sl.y, clip, () => {
      this.sprites.stamp(ctx, st, x, sl.y);
      if (p.label && px > 22) {
        ctx.font = `800 ${Math.round(px * 0.24)}px Inter, sans-serif`;
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.label, x, sl.y - px * 0.38);
      }
      if (p.kind === 'windmill')
        drawSails(ctx, x, sl.y - px * 0.7, px * 0.5, f.time * 1.1, f.worldBoil);
    });
  }

  /** A telegraph pole, its wires sagging back to the farther pole. */
  private drawPole(
    p: Placed,
    sl: { x: number; y: number; z: number; s: number },
    clip: number,
    haze: number,
    boil: number,
  ): void {
    const ctx = this.ctx;
    const x = sl.x + p.lateral * sl.s;
    const px = sl.s * spriteHeightM('pole');
    const k = px / 100;
    const arms = [
      x - POLE_ARM.x * k,
      sl.y + POLE_ARM.y * k,
      x + POLE_ARM.x * k,
      sl.y + POLE_ARM.y * k,
    ];
    const prev = this.lastPole;
    this.lastPole = { d: p.d, arms };
    if (sl.y - px >= clip) return;
    const alpha = haze * Math.min(1, Math.max(0, (px - 4) / 8));
    ctx.globalAlpha = alpha;
    this.behindCrest(sl.y, clip, () => {
      if (prev && prev.d - p.d < POLE_EVERY_M * 1.5) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(0.5, Math.min(1.4, k * 0.5));
        ctx.beginPath();
        for (const j of [0, 2]) {
          const [x0, y0, x1, y1] = [prev.arms[j], prev.arms[j + 1], arms[j], arms[j + 1]];
          // A gentle sag below the straight line, in proportion to the span on screen.
          const sag = Math.hypot(x1 - x0, y1 - y0) * 0.06 + 1;
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag, x1, y1);
        }
        ctx.stroke();
      }
      if (x + px < -50 || x - px > this.width + 50) return;
      const st = this.sprites.get('pole', px, boil);
      if (st) this.sprites.stamp(ctx, st, x, sl.y);
    });
  }

  /** The riders and whatever shares the road with them, the farthest first. */
  private drawActors(f: SketchFrame, cam: Camera): void {
    const { ctx, width: W } = this;
    const nearest = 1.5 - f.pose.back;
    // Stopped, the riders boil with the rest of the picture; riding, their pedalling does it.
    const boil = f.paused ? f.boil : null;
    const place = (ahead: number) => placeOnRoad(cam, f.riderD + ahead);
    const rider = (ahead: number, lateral: number, look: 'me' | 'grandma' | 'ghost') => () => {
      const p = place(ahead);
      const grandma = look === 'grandma';
      this.riders.draw(ctx, p.x + lateral * p.s, p.y, p.s, {
        grandma,
        crank: grandma ? f.grandmaCrank : f.crank,
        time: f.time,
        boosting: grandma && f.boosting,
        lean: leanAt(f.course, f.riderD + ahead, f.speed),
        boil,
        outfits: f.outfits,
        ghost: look === 'ghost',
      });
      if (grandma) drawGrandmaMarks(ctx, f, p.x + lateral * p.s, p.y, p.s);
    };
    const sprite = (a: Actor) => () => {
      const p = place(a.ahead);
      const px = p.s * spriteHeightM(a.kind) * a.size;
      const st = this.sprites.get(a.kind, px, 0, a.color);
      if (!st) return;
      ctx.globalAlpha = a.alpha;
      this.sprites.stamp(ctx, st, p.x + a.lateral * p.s, p.y - (a.lift ?? 0) * p.s);
      ctx.globalAlpha = 1;
    };
    const queue: { ahead: number; draw: () => void }[] = [
      { ahead: 0, draw: rider(0, RIDER_LATERAL_M, 'me') },
      { ahead: f.grandmaGap, draw: rider(f.grandmaGap, -RIDER_LATERAL_M, 'grandma') },
    ];
    const ghost = f.ghostGap;
    if (ghost !== null && Math.abs(ghost) < GHOST_SHOWN_M)
      queue.push({ ahead: ghost, draw: rider(ghost, GHOST_LATERAL_M, 'ghost') });
    for (const a of eventActors(f))
      if (a.alpha > 0.02) queue.push({ ahead: a.ahead, draw: sprite(a) });
    const banner = f.banner;
    const arch = (p: { x: number; y: number; s: number }, label: string) =>
      drawArch(ctx, p.x, p.y, p.s, ROAD_HALF_M + 0.4, label, BANNER_COLOR, f.worldBoil);
    if (banner)
      queue.push({ ahead: banner.ahead, draw: () => arch(place(banner.ahead), banner.label) });
    queue.sort((a, b) => b.ahead - a.ahead);
    ctx.globalAlpha = 1;
    for (const item of queue) if (item.ahead > nearest) item.draw();
    if (f.speech && f.grandmaGap > nearest) {
      const gm = place(f.grandmaGap);
      const hx = gm.x - RIDER_LATERAL_M * gm.s;
      drawBubble(ctx, hx, gm.y - 1.85 * gm.s, f.speech, Math.min(380, W * 0.7), W, f.boil);
    }
  }
}

/** Speed streaks when pushing over target, and when flying down a descent. */
function streakIntensity(f: SketchFrame): number {
  const push = Math.min(1, Math.max(0, (f.effort - 1.05) * 6));
  const fast = Math.min(0.7, Math.max(0, (f.speed - 12.5) / 6));
  return Math.max(push, fast);
}
