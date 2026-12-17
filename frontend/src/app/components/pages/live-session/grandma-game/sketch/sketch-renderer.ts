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
import { PANORAMA_W, bakePanorama, bakePaper, bakeSky } from './sketch-backdrop';
import {
  BRANCH_M,
  POLE_EVERY_M,
  Placed,
  ROAD_HALF_M,
  Terrain,
  firstAfter,
  lookAt,
  onSideRoad,
  terrainAt,
} from './sketch-course';
import { Actor, drawGrandmaMarks, drawWeather, eventActors } from './sketch-events';
import { FillBatch } from './sketch-batch';
import { GROUND_LAYERS, Screen, drawGround, farGround } from './sketch-fields';
import {
  drawArch,
  drawBirds,
  drawBubble,
  drawSails,
  drawSignpost,
  drawSpeedStreaks,
} from './sketch-figures';
import {
  DASH_PAINT,
  FENCE_GONE_M,
  FENCE_LATERAL_M,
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
import { LIGHTS, Light, Look, lit, mixColor } from './sketch-looks';
import { drawAmbient } from './sketch-particles';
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
  /** The rider asked for less motion: no speed streaks rushing at the edges. */
  calm: boolean;
}

/** How much is drawn: a slow machine draws a shorter road with fewer trimmings. */
export interface Detail {
  drawM: number;
  /** Furrows, grass, fences, and the scenery far out in the fields. */
  extras: boolean;
}

const RIDER_LATERAL_M = 0.95;
/** An animal or a fan fades over its last metres before the camera. */
const ACTOR_FADE_M = 2.5;
/** Nearer than this ahead nothing on the road can be behind a crest: no clipping to pay for. */
const CREST_FREE_M = 12;
const GHOST_LATERAL_M = 1.9;
/** Beyond this the ghost is a dot on the map, not a rider worth drawing. */
const GHOST_SHOWN_M = 160;
/** Nearer than this a drawing is right against the lens: it has left the picture. */
const NEAREST_DOODLE_M = 1.5;
/**
 * A drawing dissolves as it comes up to the lens, over these metres, and as it grows past
 * the screen's height (from `TOO_TALL` screens tall, gone at `FAR_TOO_TALL`). Without it a
 * tree by the road ends as a soft smear, many times its baked size, swept across the riders.
 */
const LENS_FADE_M = [2.5, 9] as const;
const TOO_TALL = 1.5;
const FAR_TOO_TALL = 2.6;
/** Without extras, only what stands this close to the road is drawn. */
const LITE_LATERAL_M = 22;
const PANORAMA_H = 0.2;
/** The sky is baked for the lowest horizon any camera has. */
const SKY_H = 0.5;
/** The hills of one region fade into the next one's over this long, ms. */
const PANORAMA_FADE_MS = 3000;
/** Side roads at a junction are drawn this far from it, metres, and seen from this near. */
const BRANCH_SEEN_M = 650;
const ARCH_COLOR = '#d8452f';
const BANNER_COLOR = '#2f7fb8';

export class SketchRenderer {
  private readonly ctx: Ctx;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private sky?: Surface;
  /** The sky's colours it was baked with. */
  private skyFor = '';
  /** The previous region's sky, under the new one while it fades in. */
  private oldSky?: Surface;
  private panorama?: Surface;
  private panoramaFor: string | null = null;
  /** The previous region's hills, fading out, and when the fade began. */
  private oldPanorama?: Surface;
  private fadeSince = 0;
  /** Tint, vignette and grain multiplied over the whole picture (only with extras). */
  private paper?: Surface;
  /** The looks met so far, in the current light, by key. */
  private readonly lits = new Map<string, Look>();
  /** The haze laid along the horizon, for one horizon height and one look. */
  private hazeBand: { y: number; key: string; fill: CanvasGradient } | null = null;
  private light: Light = LIGHTS.day;
  private detail: Detail = { drawM: 1500, extras: true };
  private atlas = new Atlas(1024);
  private sprites = new SpriteCache(this.atlas, 1);
  private riders = new RiderStamps(this.atlas, 1);
  /** The sheet's tidy-ups seen so far (see `watchSheet`). */
  private tidies = 0;
  private warmed = '';
  /** The sheet's detail when the ride stopped (see `watchSheet`); null while it moves. */
  private detailBeforePause: number | null = null;
  /** Sheets made so far: a new one holds nothing, whatever the old one's count of wipes. */
  private sheets = 0;
  /** The road paint in the current light. */
  private dashPaint?: string;
  /** The farther pole already drawn, to string the wires to the next one. */
  private lastPole: { d: number; arms: number[] } | null = null;
  /** The ground's fills, collected strip by strip and painted together. */
  private readonly ground = new FillBatch(GROUND_LAYERS);

  constructor(readonly canvas: Surface) {
    const ctx = context2d(canvas, true);
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
  }

  /**
   * Sizes the canvas. Setting a canvas's size clears it: call this right before `draw`, in
   * the same frame, or the stage shows a blank one.
   */
  resize(width: number, height: number, dpr: number): void {
    if (!width || !height) return;
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    const side = atlasSide(width, height, dpr);
    if (dpr !== this.dpr || side > this.atlas.side) this.newSheet(side, dpr);
    this.sprites.setScreen(height);
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.dropBackdrop();
    this.riders.setAnchor(focalPx(width, height) / NEAREST_BACK_M);
  }

  setLight(light: Light): void {
    if (light === this.light) return;
    this.light = light;
    this.dropBackdrop();
    this.dashPaint = undefined;
    this.lits.clear();
    // Every drawing is baked in the light: bake them again in the new one.
    this.atlas.wipe();
  }

  /**
   * The browser lost the graphics memory and gave it back (a driver reset, a phone that
   * took it for another app): the canvas is blank and so is everything that was baked.
   */
  restore(): void {
    if (!this.width) return;
    this.newSheet(this.atlas.side, this.dpr);
    this.dropBackdrop();
    this.riders.setAnchor(focalPx(this.width, this.height) / NEAREST_BACK_M);
  }

  /** A sheet of another size, or a blank one: the old one's memory goes back at once. */
  private newSheet(side: number, dpr: number): void {
    this.atlas.release();
    this.atlas = new Atlas(side);
    this.sprites = new SpriteCache(this.atlas, dpr);
    this.riders = new RiderStamps(this.atlas, dpr);
    this.sprites.setScreen(this.height);
    this.tidies = 0;
    this.detailBeforePause = null;
    this.sheets++;
  }

  /** The sky, the hills and the paper are painted again when next needed. */
  private dropBackdrop(): void {
    this.sky = this.oldSky = undefined;
    this.paper = undefined;
    this.hazeBand = null;
    this.panoramaFor = null;
    this.panorama = this.oldPanorama = undefined;
  }

  setDetail(detail: Detail): void {
    this.detail = detail;
  }

  /** Bake every drawing again (the lettering font has just arrived). */
  rebake(): void {
    this.atlas.wipe();
  }

  /**
   * Draws a frame. On a sheet that holds nothing for this picture yet (a new road, another
   * light or size, the lettering font just arrived) the frame is drawn again until every
   * drawing it needs is inked at its own size: the ride opens on a finished picture (behind
   * the loading screen for the first one), where it used to show a second or two of soft
   * stand-ins and slow frames while the drawings came a few at a time.
   */
  draw(f: SketchFrame): void {
    if (!this.width || !this.height || !f.course.length) return;
    const sheet = `${this.sheets}.${this.atlas.wipes}`;
    const key = `${f.course.id}|${sheet}|${f.outfits}|${this.width}x${this.height}`;
    if (this.warmed === key) return this.paint(f, false);
    this.warmed = key;
    this.atlas.eager = true;
    try {
      for (let pass = 0; pass < 3; pass++) {
        const before = this.atlas.size;
        this.paint(f, pass === 0);
        if (this.atlas.size === before) break;
      }
    } finally {
      this.atlas.eager = false;
    }
  }

  /** `cold`: the sheet is being filled for this picture (see `draw`). */
  private paint(f: SketchFrame, cold: boolean): void {
    const { ctx, width: W, height: H, dpr } = this;
    // The country under the wheels sets the sky, the hills and the air.
    const here = lookAt(f.course, f.riderD);
    const look = this.lit(here);
    // Between two regions the ground changes colour every few hundred metres, but the sky
    // and the hills are those of the nearer one: painting them again at every shade stalled
    // the ride eight times a crossing. They change once, halfway, one fading into the other.
    const land = here.land ?? here;
    if (this.panoramaFor !== land.key) {
      this.oldPanorama = this.panorama;
      this.oldSky = this.sky;
      this.fadeSince = performance.now();
      this.panorama = bakePanorama(H * PANORAMA_H, dpr, this.lit(land));
      this.panoramaFor = land.key;
    }
    this.bakeSkyFor(land);
    if (this.oldSky === this.sky) this.oldSky = undefined;
    if (this.detail.extras) this.paper ??= bakePaper(W, H, this.light.paper);
    this.sprites.setLight(this.light);
    this.riders.setLight(this.light);
    this.sprites.beginFrame();
    this.riders.beginFrame();
    // Every pedal position ready before the first frame (and after the sheet was wiped).
    if (cold) this.riders.prewarm(f.outfits);
    const cam = this.camera(f);
    const slices = projectRoad(cam);
    const horizon = H * f.pose.horizon;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    // The land between the horizon and the farthest strip; the strips cover all below it.
    const farthest = slices.reduce((top, sl) => Math.min(top, sl.y), H);
    ctx.fillStyle = farGround(look);
    ctx.fillRect(0, horizon - 2, W, Math.max(0, Math.min(H, farthest + 2) - horizon + 2));
    const fade = Math.min(1, (performance.now() - this.fadeSince) / PANORAMA_FADE_MS);
    if (fade >= 1) this.oldPanorama = this.oldSky = undefined;
    if (this.oldSky) this.blitSky(this.oldSky, horizon);
    ctx.globalAlpha = this.oldSky ? fade : 1;
    this.blitSky(this.sky!, horizon);
    ctx.globalAlpha = 1;
    this.drawSky(f, horizon, here);
    this.drawRoad(f, slices, cam, look);
    if (!f.calm) drawSpeedStreaks(ctx, W, H, W / 2, horizon, f.time, streakIntensity(f));
    this.drawActors(f, cam, slices);
    drawAmbient(ctx, W, H, horizon, f.time, here, this.detail.extras);
    drawWeather(ctx, f, W, H, horizon, f.calm);
    if (this.paper && this.detail.extras) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.paper, 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.watchSheet(f.paused);
  }

  /** The sky of the hour, washed toward the region's own sky where it has one. */
  private bakeSkyFor(look: Look): void {
    const own = look.sky;
    const key = own ? `${look.key}` : '';
    if (this.sky && this.skyFor === key) return;
    const light = this.light;
    const sky = own
      ? (light.sky.map((c, i) => mixColor(c, lit(own.colors[i], light), own.amount)) as [
          string,
          string,
          string,
        ])
      : light.sky;
    this.sky = bakeSky(this.width, this.height * SKY_H, this.dpr, { ...light, sky });
    this.skyFor = key;
  }

  /** A look's colours as the current light shows them. */
  private lit(base: Look): Look {
    const cached = this.lits.get(base.key);
    if (cached) return cached;
    const l = (c: string) => lit(c, this.light);
    const look: Look = {
      ...base,
      open: base.open.map(l),
      slopes: base.slopes.map(l),
      rock: base.rock.map(l),
      snow: base.snow.map(l),
      verge: l(base.verge),
      road: l(base.road),
      cobble: l(base.cobble),
      haze: l(base.haze),
      hedge: base.hedge && l(base.hedge),
      hills: {
        ...base.hills,
        far: l(base.hills.far),
        mid: l(base.hills.mid),
        near: l(base.hills.near),
      },
      water: base.water && {
        ...base.water,
        color: l(base.water.color),
        shore: l(base.water.shore),
      },
      rows: base.rows && { ...base.rows, colors: base.rows.colors.map(l) },
    };
    if (this.lits.size > 64) this.lits.clear();
    this.lits.set(base.key, look);
    return look;
  }

  /** The haze over the farthest fields: the land melts into the air where it meets the sky. */
  private drawHaze(horizon: number, look: Look): void {
    const { ctx, width: W, height: H } = this;
    const depth = H * 0.05;
    if (!this.hazeBand || this.hazeBand.y !== horizon || this.hazeBand.key !== look.key) {
      const g = ctx.createLinearGradient(0, horizon - 2, 0, horizon + depth);
      const n = Number.parseInt(look.haze.slice(1), 16);
      const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      g.addColorStop(0, `rgba(${rgb},0.8)`);
      g.addColorStop(0.3, `rgba(${rgb},0.35)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      this.hazeBand = { y: horizon, key: look.key, fill: g };
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.hazeBand.fill;
    ctx.fillRect(0, horizon - 2, W, depth + 2);
  }

  /**
   * A sheet still mostly in use once tidied is too small for this much detail. A stopped
   * ride is traced again and again, three drawings where a moving one needs one: what that
   * costs in detail is given back when the ride moves on.
   */
  private watchSheet(paused: boolean): void {
    if (paused) this.detailBeforePause ??= this.sprites.detail;
    else if (this.detailBeforePause !== null) {
      this.sprites.detail = this.detailBeforePause;
      this.detailBeforePause = null;
    }
    if (this.atlas.tidies === this.tidies) return;
    this.tidies = this.atlas.tidies;
    if (this.atlas.crowded) this.sprites.coarser();
  }

  private camera(f: SketchFrame): Camera {
    const { width, height } = this;
    const { course, riderD, camY, pose } = f;
    return { course, riderD, camY, pose, width, height, drawM: this.detail.drawM };
  }

  private drawSky(f: SketchFrame, horizon: number, here: Look): void {
    const { ctx, width: W, height: H, light } = this;
    const { time, boil } = f;
    // A full turn of the road scrolls the whole panorama once: a loop closes on itself.
    const turn = -(f.heading / (Math.PI * 2)) * PANORAMA_W;
    const drift = ((turn % PANORAMA_W) + PANORAMA_W) % PANORAMA_W;
    const lift = horizon - H * 0.4;
    const veil = here.sunVeil ?? 0;
    if (light.sun && veil < 0.95) {
      ctx.globalAlpha = 1 - veil;
      const size = Math.min(W, H) * 0.17;
      const x = W * light.sun.x;
      const y = H * light.sun.y + lift;
      const low = light.sun.y >= 0.3;
      // Over the desert, when the sun is low, it has a twin.
      if (low && here.skyline === 'buttes') {
        const twin = this.sprites.get('sun', size * 0.62, boil, TWIN_SUN);
        if (twin) this.sprites.stamp(ctx, twin, x - size * 0.95, y - size * 0.22);
      }
      const sun = this.sprites.get('sun', size, boil, light.sunColor);
      if (sun) this.sprites.stamp(ctx, sun, x, y);
      if (low && !veil) drawFlyingBike(ctx, W, H * 0.13 + lift * 0.3, Math.min(W, H) * 0.05, time);
      ctx.globalAlpha = 1;
    }
    // Clouds thin out where the sun is veiled (under the sea there are none).
    ctx.globalAlpha = 0.85 * (1 - veil);
    for (let i = 0; i < light.clouds; i++) {
      const span = W + 260;
      const px = 34 + ((i * 37) % 26);
      const x =
        ((((0.15 + i * 0.37) * W + time * (4 + i * 2) + drift * 0.25) % span) + span) % span;
      const st = this.sprites.get('cloud', px, boil);
      if (st)
        this.sprites.stamp(ctx, st, x - 130, H * (0.08 + ((i * 5) % 3) * 0.06) + px * 0.6 + lift);
    }
    // No birds under the sea.
    if (!here.particles?.bubbles) drawBirds(ctx, W, H, time, drift);
    ctx.globalAlpha = 1;
    if (this.oldPanorama) this.blitPanorama(this.oldPanorama, drift, horizon);
    if (this.panorama) {
      const since = performance.now() - this.fadeSince;
      ctx.globalAlpha = this.oldPanorama ? Math.min(1, since / PANORAMA_FADE_MS) : 1;
      this.blitPanorama(this.panorama, drift, horizon);
      ctx.globalAlpha = 1;
    }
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

  private drawRoad(f: SketchFrame, slices: Slice[], cam: Camera, look: Look): void {
    const { ctx, detail } = this;
    const screen: Screen = {
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      drawM: detail.drawM,
      time: f.time,
    };
    // 1. The ground, far to near: each strip is opaque and hides what is beyond a crest.
    // Strips side by side on screen are painted together, a fill per colour; a strip partly
    // behind nearer ground is painted before those that cover it.
    const ground = this.ground;
    for (let i = slices.length - 1; i > 0; i--) {
      const far = slices[i];
      const near = slices[i - 1];
      if (far.y >= far.clip) continue;
      drawGround(ground, far, near, screen, this.lit(lookAt(f.course, far.d)));
      if (near.y > far.clip + 1) ground.flush(ctx);
    }
    ground.flush(ctx);
    this.drawHaze(this.height * f.pose.horizon, look);
    // 2. The lines on it, each in one piece from the horizon down.
    const runs = visibleRuns(slices);
    if (detail.extras && look.furrows && !look.rows) drawFurrows(ctx, runs, look);
    drawCobbles(ctx, cam, slices);
    drawEdges(ctx, runs, f.worldBoil);
    this.dashPaint ??= lit(DASH_PAINT, this.light);
    drawCentreLine(ctx, cam, slices, f.worldBoil, this.dashPaint);
    this.drawBranches(f, cam, slices);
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
      const there = this.lit(lookAt(f.course, d));
      const mouth = (lateral: number) => onSideRoad(f.course, d, lateral, 1);
      const verge = ROAD_HALF_M + 1;
      if (shown && terrainAt(f.course, d) < Terrain.Rock && !mouth(verge) && !mouth(-verge))
        drawGrass(ctx, p, d, there);
      const fenced = shown && open && there.fence && fenceAt(d) && !mouth(FENCE_LATERAL_M);
      const post = fenced ? p : null;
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

  /** How much is left of a drawing `z` metres from the lens and `px` tall (see `LENS_FADE_M`). */
  private lensFade(z: number, px: number): number {
    const near = 1 - fadeOut(z, LENS_FADE_M[0], LENS_FADE_M[1]);
    const tall = fadeOut(px / this.height, TOO_TALL, FAR_TOO_TALL);
    return Math.min(near, tall);
  }

  /**
   * Draws `paint` limited to what nearer ground leaves visible: a drawing behind a crest
   * shows its top above it, instead of popping up whole once its foot comes into view.
   */
  private behindCrest(footY: number, clip: number, paint: () => void): void {
    if (footY <= clip) return paint();
    // Beyond the road that is drawn, or under ground that fills the screen: nothing shows.
    if (!(clip > 0)) return;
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
    const foot = placeOnRoad(cam, p.d);
    const sl = p.lift ? { ...foot, y: foot.y - p.lift * foot.s } : foot;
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
          drawSignpost(
            ctx,
            sl.x + p.lateral * sl.s,
            sl.y,
            sl.s,
            p.label ?? '',
            f.worldBoil,
            this.width,
          ),
        );
      return;
    }
    if (!this.detail.extras && Math.abs(p.lateral) > LITE_LATERAL_M && p.kind !== 'peak') return;
    const x = sl.x + p.lateral * sl.s;
    const px = sl.s * spriteHeightM(p.kind) * p.size;
    // By its own top, not its foot's: a balloon floats over the crest that hides the ground.
    if (x + px < -50 || x - px > this.width + 50 || sl.y - px >= clip) return;
    // Fades in as it grows out of a speck, and out as it passes the lens.
    const alpha = haze * Math.min(1, Math.max(0, (px - 4) / 8)) * this.lensFade(sl.z, px);
    if (alpha <= 0.01) return;
    const st = this.sprites.get(p.kind, px, f.worldBoil, p.color);
    if (!st) return;
    ctx.globalAlpha = alpha;
    this.behindCrest(foot.y, clip, () => {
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

  /**
   * The roads the ride does not take at a junction: the first stretch of each, leaving the
   * road at its own angle, in the road's colour.
   */
  private drawBranches(f: SketchFrame, cam: Camera, slices: Slice[]): void {
    const ctx = this.ctx;
    const camD = f.riderD - f.pose.back;
    for (const b of f.course.branches) {
      const z = b.d - camD;
      if (z < 4 || z > BRANCH_SEEN_M) continue;
      const look = this.lit(lookAt(f.course, b.d));
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      const edge = (t: number, side: number) => {
        // `t` metres out along the side road, on its left (-1) or right (1) edge.
        const forward = t * cos - side * sin * ROAD_HALF_M;
        const across = t * sin + side * cos * ROAD_HALF_M;
        const p = placeOnRoad(cam, Math.max(camD + 1.5, b.d + forward));
        return [p.x + across * p.s, p.y] as const;
      };
      const steps = [ROAD_HALF_M, 12, 25, 45, BRANCH_M];
      const left = steps.map((t) => edge(t, -1));
      const right = steps.map((t) => edge(t, 1)).reverse();
      const outline = [...left, ...right];
      const clip = clipFor(slices, b.d);
      ctx.globalAlpha = this.hazeAt(z) * fadeOut(z, BRANCH_SEEN_M * 0.7, BRANCH_SEEN_M);
      this.behindCrest(Math.max(...outline.map(([, y]) => y)), clip, () => {
        ctx.fillStyle = look.road;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1;
        ctx.beginPath();
        outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        for (const line of [left, right])
          line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      });
    }
    ctx.globalAlpha = 1;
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
    // The pole and the wires strung to it dissolve together as it reaches the lens: wires
    // cut off the moment their pole left the picture blinked across half the sky.
    const alpha = haze * Math.min(1, Math.max(0, (px - 4) / 8)) * this.lensFade(sl.z, px);
    if (alpha <= 0) return;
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
  private drawActors(f: SketchFrame, cam: Camera, slices: Slice[]): void {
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
      // Gone by the time the camera reaches it, not cut off in front of the lens.
      ctx.globalAlpha = a.alpha * Math.min(1, Math.max(0, (a.ahead - nearest) / ACTOR_FADE_M));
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
    for (const item of queue) {
      if (item.ahead <= nearest) continue;
      // Whoever is ahead, over a crest, shows what the crest leaves of them.
      const d = f.riderD + item.ahead;
      if (item.ahead < CREST_FREE_M) item.draw();
      else this.behindCrest(placeOnRoad(cam, d).y, clipFor(slices, d), item.draw);
    }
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

/** The second sun of the desert, smaller and redder. */
const TWIN_SUN = '#f08a4b';
/** Every this many seconds of a ride, a bike crosses the sky while the sun is low. */
const BIKE_EVERY_S = 210;
const BIKE_CROSSING_S = 9;

/**
 * Now and then, when the sun is low, a boy on a bike with a basket on the handlebars sails
 * across the top of the sky, well above the sun: a silhouette in ink, pedalling, a blanket
 * fluttering from the basket, gone in a few seconds. `y` is its height, `r` its size.
 */
function drawFlyingBike(ctx: Ctx, W: number, y: number, r: number, time: number): void {
  const t = (time + 60) % BIKE_EVERY_S;
  const p = t / BIKE_CROSSING_S;
  if (p >= 1) return;
  const x = -r * 3 + p * (W + r * 6);
  const k = r / 10;
  const crank = t * 7;
  ctx.save();
  ctx.translate(x, y - Math.sin(p * Math.PI) * r + Math.sin(t * 2.2) * k * 0.6);
  ctx.rotate(-0.1 + Math.sin(t * 1.3) * 0.03);
  ctx.globalAlpha = Math.min(1, Math.sin(p * Math.PI) * 4) * 0.92;
  ctx.strokeStyle = ctx.fillStyle = '#2a2622';
  ctx.lineCap = ctx.lineJoin = 'round';
  // Speed lines behind.
  ctx.lineWidth = Math.max(0.6, k * 0.35);
  ctx.beginPath();
  for (const [dy, len] of [
    [-6, 6],
    [-2, 9],
    [2, 7],
    [5.5, 5],
  ]) {
    ctx.moveTo(-10 * k, dy * k);
    ctx.lineTo((-10 - len) * k, dy * k);
  }
  ctx.stroke();
  // Wheels with their spokes.
  ctx.lineWidth = Math.max(1, k * 0.7);
  ctx.beginPath();
  for (const cx of [-6.5, 6.5]) {
    ctx.moveTo((cx + 3.6) * k, 4 * k);
    ctx.arc(cx * k, 4 * k, 3.6 * k, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.lineWidth = Math.max(0.5, k * 0.25);
  ctx.beginPath();
  for (const cx of [-6.5, 6.5])
    for (let i = 0; i < 4; i++) {
      const a = crank * 0.5 + (i * Math.PI) / 4;
      ctx.moveTo((cx + Math.cos(a) * 3.4) * k, (4 + Math.sin(a) * 3.4) * k);
      ctx.lineTo((cx - Math.cos(a) * 3.4) * k, (4 - Math.sin(a) * 3.4) * k);
    }
  ctx.stroke();
  // Frame, saddle, bars, the basket.
  ctx.lineWidth = Math.max(1, k * 0.8);
  ctx.beginPath();
  ctx.moveTo(-6.5 * k, 4 * k);
  ctx.lineTo(-1.5 * k, 3.6 * k);
  ctx.lineTo(4.6 * k, -1.2 * k);
  ctx.lineTo(6.5 * k, 4 * k);
  ctx.moveTo(-1.5 * k, 3.6 * k);
  ctx.lineTo(-3 * k, -1.6 * k);
  ctx.lineTo(4.6 * k, -1.2 * k);
  ctx.moveTo(-6.5 * k, 4 * k);
  ctx.lineTo(-3 * k, -1.6 * k);
  ctx.moveTo(-4.4 * k, -2 * k);
  ctx.lineTo(-1.8 * k, -2 * k);
  ctx.moveTo(4.6 * k, -1.2 * k);
  ctx.lineTo(4.2 * k, -3.8 * k);
  ctx.lineTo(3 * k, -4.2 * k);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(5 * k, -3.6 * k);
  ctx.lineTo(9.4 * k, -3.6 * k);
  ctx.lineTo(8.8 * k, -0.6 * k);
  ctx.lineTo(5.4 * k, -0.6 * k);
  ctx.closePath();
  ctx.fill();
  // The blanket in the basket, fluttering back over the bars, a small round head peeking.
  const flap = Math.sin(t * 9) * 0.8;
  ctx.beginPath();
  ctx.moveTo(6 * k, -3.4 * k);
  ctx.quadraticCurveTo(7.2 * k, -7.4 * k, 8.6 * k, -5 * k);
  ctx.quadraticCurveTo(6 * k, (-5.6 + flap) * k, 2.6 * k, (-5.2 + flap) * k);
  ctx.quadraticCurveTo(4.4 * k, -4.4 * k, 6 * k, -3.4 * k);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(7.6 * k, -6.4 * k, 1.3 * k, 0, Math.PI * 2);
  ctx.fill();
  // The rider: legs on the turning pedals, back bent, hood up, hands on the bars.
  const pedal = (a: number) => [-1.5 + Math.cos(a) * 1.6, 3.6 + Math.sin(a) * 1.6];
  const [ax, ay] = pedal(crank);
  const [bx, by] = pedal(crank + Math.PI);
  ctx.lineWidth = Math.max(1, k * 1.1);
  ctx.beginPath();
  ctx.moveTo(-3 * k, -2.6 * k);
  ctx.lineTo(((-3 + ax) / 2 + 1) * k, ((-2.6 + ay) / 2 - 0.4) * k);
  ctx.lineTo(ax * k, ay * k);
  ctx.moveTo(-3 * k, -2.6 * k);
  ctx.lineTo(((-3 + bx) / 2 + 1) * k, ((-2.6 + by) / 2 - 0.4) * k);
  ctx.lineTo(bx * k, by * k);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-3.6 * k, -2.6 * k);
  ctx.quadraticCurveTo(-2.6 * k, -8.4 * k, 0.6 * k, -8 * k);
  ctx.lineTo(1.6 * k, -6.6 * k);
  ctx.quadraticCurveTo(-0.6 * k, -4.4 * k, -2 * k, -2.2 * k);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = Math.max(1, k * 0.8);
  ctx.beginPath();
  ctx.moveTo(0.4 * k, -7 * k);
  ctx.lineTo(3.4 * k, -4.4 * k);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(1.2 * k, -9.4 * k, 1.8 * k, 0, Math.PI * 2);
  ctx.moveTo(-0.4 * k, -10 * k);
  ctx.quadraticCurveTo(-1.6 * k, -9 * k, -1.2 * k, -7.4 * k);
  ctx.lineTo(0.6 * k, -8 * k);
  ctx.fill();
  ctx.restore();
}
