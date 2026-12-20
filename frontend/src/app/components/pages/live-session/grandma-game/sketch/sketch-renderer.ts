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
import { Backcloth } from './sketch-backcloth';
import { PANORAMA_W } from './sketch-backdrop';
import {
  BRANCH_M,
  Branch,
  Course,
  POLE_EVERY_M,
  Placed,
  ROAD_HALF_M,
  Terrain,
  cobbledAt,
  featureAt,
  firstAfter,
  lookAt,
  onSideRoad,
  terrainAt,
} from './sketch-course';
import { Actor, drawGrandmaMarks, drawWeather, eventActors, presence } from './sketch-events';
import { FillBatch } from './sketch-batch';
import {
  BuiltScene,
  Piece,
  builtOver,
  builtPieces,
  groundLook,
  inTunnel,
  tunnelView,
} from './sketch-built';
import { GROUND_LAYERS, Screen, drawGround, farGround } from './sketch-fields';
import {
  drawArch,
  drawBirds,
  Box,
  bubbleDodge,
  drawBubble,
  drawSails,
  drawSignpost,
  drawSpeedStreaks,
} from './sketch-figures';
import {
  FENCE_GONE_M,
  GRASS_GONE_M,
  PaintAt,
  ROADSIDE_COLOURS,
  ROADSIDE_COARSE_M,
  ROADSIDE_GONE_M,
  ROADSIDE_LATERAL_M,
  RoadPoint,
  RoadsideColours,
  SNOWPOLE_STEPS,
  VERGE_STEP_M,
  clipFor,
  drawCentreLine,
  drawCobbles,
  drawEdges,
  drawFencePost,
  drawFurrows,
  drawGrass,
  drawRoadside,
  drawSlabs,
  drawSolidLines,
  fadeOut,
  fenceAt,
  visibleRuns,
  wallAt,
} from './sketch-ground';
import { FAR_FROM_M, FAR_TO_M } from './sketch-far-scenery';
import { Ctx, INK, Surface, context2d, hash, mix } from './sketch-ink';
import { landAt } from './sketch-land';
import { LIGHTS, Light, Look, Roadside, WHITE_DASHES, lit } from './sketch-looks';
import { Season, seasonColour } from './sketch-seasons';
import { drawAmbient } from './sketch-particles';
import { bladeLean, drawBreath, drawRoadPaint, drawSweat, windNow } from './sketch-effort';
import { Camera, Slice, focalPx, leanAt, placeOnRoad, projectRoad } from './sketch-projection';
import { RaisedLand, landGrown } from './sketch-raised';
import { RiderStamps } from './sketch-riders';
import { SheetWatch } from './sketch-quality';
import { POLE_ARM, SpriteCache, spriteHeightM } from './sketch-sprites';
import { BEHIND_FADE_M, NEAREST_BACK_M, WorldView } from './sketch-world';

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
  /**
   * The full landscape, for a machine with time to spare: copses and tree lines far out in
   * the fields, flowers and brushwork in the meadows, both verges in grass, more clouds. All
   * of it small drawings already on the sheet and flat fills: it adds copies, not pixels.
   */
  rich: boolean;
}

const RIDER_LATERAL_M = 0.95;
/** An animal or a fan fades over its last metres before the camera. */
const ACTOR_FADE_M = 2.5;
/** Nearer than this ahead nothing on the road can be behind a crest: no clipping to pay for. */
const CREST_FREE_M = 12;
/**
 * The ghost rides the middle of the road, between the rider and grandma: in a lane beside
 * the rider's it stood right over the rider, as a double image, whenever it was a few metres
 * ahead (the start of every second ride).
 */
const GHOST_LATERAL_M = 0;
/** Beyond this the ghost is a dot on the map, not a rider worth drawing. */
const GHOST_SHOWN_M = 160;
/** Nearer than this a drawing is right against the lens: it has left the picture. */
const NEAREST_DOODLE_M = 1.5;
/**
 * A drawing dissolves as it comes up to the lens, over these metres; as it grows past the
 * screen's height (from `TOO_TALL` screens tall, gone at `FAR_TOO_TALL`): by then it is
 * leaving the picture, and until it has, it hides the sun and half the sky; and as it is
 * enlarged past the largest size it was inked at (from `TOO_SOFT` times that size, gone at
 * `FAR_TOO_SOFT`). Without it a tree by the road ends as a soft smear, many times its baked
 * size, swept across the riders. Inking the trees larger instead filled the sheet at every
 * border (a fir a screen tall is two fifths of a page): fading them a little sooner costs
 * nothing.
 */
const LENS_FADE_M = [2.5, 9] as const;
const TOO_TALL = 0.6;
const FAR_TOO_TALL = 0.95;
const TOO_SOFT = 2;
const FAR_TOO_SOFT = 3.2;
/**
 * A signpost has said what it had to by the time it is this near, metres: it fades out
 * rather than grow across the roadside, its post right in front of the lens.
 */
const SIGN_FADE_M = [9.5, 17] as const;
/**
 * The dials down the right of a screen wider than `HUD_FROM_PX` cover this much of it, CSS px
 * (ui/side-stack). Nothing the rider has to read, nor the sun, is drawn under them.
 */
const HUD_SIDE_PX = 256;
const HUD_FROM_PX = 640;
/** A sign fades over this share of the screen's width before its post goes under the dials. */
const SIGN_EDGE_FADE = 0.06;
/** The size has to hold this long before the drawings are made again for it, ms. */
const SETTLE_MS = 120;
/** After a change of sharpness the sheet holds both sizes for a while: not a sign of crowding. */
const MIXED_SHEET_MS = 4000;
/** The next country's sky and hills are painted from this far before its border, metres. */
const NEXT_LAND_M = 900;
/** The land's skyline is hazy when it is farther than this, metres (from none to full). */
const HAZE_FROM_M = [250, 600] as const;
/**
 * Grandma or the ghost, dropped so far behind that the camera no longer backs off for them,
 * dissolves over these metres from the lens: nearer than the riders ride, a rider's wheels
 * are under the bottom of the screen, behind the dials.
 */
const RIDER_FADE_M = [NEAREST_BACK_M - BEHIND_FADE_M, NEAREST_BACK_M - 0.3] as const;
/** Without extras, only what stands this close to the road is drawn. */
const LITE_LATERAL_M = 22;
/** Side roads at a junction are drawn this far from it, metres, and seen from this near. */
const BRANCH_SEEN_M = 650;
/** What darkens the side of a hill away from the light, and what warms the side that faces it. */
const LAND_SHADE = '#3c4a5c';
const LAND_GLOW = '#fff3c8';
/** The second band of clouds of the full landscape (`Detail.rich`). */
const FAR_CLOUDS = 6;
/** The far fields of the full landscape are drawn in full to the first distance, gone by the second, metres. */
const FAR_SEEN_M = [380, 620] as const;
/** Past this far from the road a drawing is out in the fields (see `Reach`), metres. */
const FIELD_FROM_M = 30;
/** How much paler the farthest of them from the road are drawn. */
const FAR_PALE = 0.3;
/** What a shower darkens the land toward, and how far, fully wet: road, verge, fields. */
const WET_SHADE = '#3b4552';
const WET_ROAD = 0.36;
const WET_VERGE = 0.16;
const WET_LAND = 0.1;
/** The riders mirrored in a wet road: how much shows, and how squashed. */
const WET_MIRROR = 0.2;
const WET_MIRROR_SQUASH = 0.45;
/** The sea mirrors the hills when the land runs flat to the horizon this far ahead, metres. */
const SEA_SEEN_M = 300;
const SEA_SQUASH = 0.45;
/** The panorama's height, a share of the screen's (as in sketch-backcloth). */
const PANORAMA_DEEP = 0.2;
const SEA_REFLECTION = 0.45;
/** The next block's target is painted this far past the banner, metres. */
const PAINT_PAST_BANNER_M = 6;
/** Sweat shows from this effort up (power over target, or over threshold). */
const SWEAT_FROM = 1.05;

/** Shafts of light from a low sun. */
const SUN_RAYS = 5;
/** What the wheels throw up: dust off a track, grit off the cobbles, snow, spray off a wet road. */
const KICK_COLOURS: Record<Kick, string> = {
  dust: '#efe3c8',
  grit: '#cfc6b6',
  snow: '#f4f7fa',
  spray: '#d3dbe4',
};
/** Specks thrown up at most, per rider: a few dozen dots in three fills. */
const KICK_SPECKS = 18;
const ARCH_COLOR = '#d8452f';
const BANNER_COLOR = '#2f7fb8';

export class SketchRenderer {
  private readonly ctx: Ctx;
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** The sky, the hills and the paper (tint, vignette and grain over the whole picture). */
  private readonly backcloth: Backcloth;
  /** The drawings are still those of the size before (see `settle`), since this time, ms. */
  private unsettled = false;
  /** What the cards cover at the top of the picture, CSS px (see `setCover`). */
  private coverTop = 0;
  private coverSky = 0;
  /** The signposts' plates drawn in this frame, and how far her words stand aside for them. */
  private plates: Box[] = [];
  private bubbleShift = 0;
  private bubbleAt = 0;
  private fittedAt = 0;
  /** When the sheet last began to hold drawings of two sharpnesses, ms. */
  private mixedSince = Number.NEGATIVE_INFINITY;
  /** The looks met so far, in the current light, by key. */
  private readonly lits = new Map<string, Look>();
  /** The haze laid along the horizon, for one horizon height and one look. */
  private hazeBand: { y: number; key: string; fill: CanvasGradient } | null = null;
  private light: Light = LIGHTS.day;
  /** Names the light (see `daylightAt`): drawings and backdrops baked in it carry it. */
  private lightKey = '';
  private season: Season = 'summer';
  /** How wet the land is from a shower, in quarters (0: dry): see `wetLook`. */
  private wet = 0;
  /** How far the panorama is scrolled, CSS px (for its reflection in the sea). */
  private drift = 0;
  /** The glow of the sun's rays, for one place and size of the sun. */
  private rays: { key: string; fill: CanvasGradient } | null = null;
  private detail: Detail = { drawM: 1500, extras: true, rich: false };
  private atlas = new Atlas(1024);
  private sprites = new SpriteCache(this.atlas, 1);
  private riders = new RiderStamps(this.atlas, 1);
  /** The sheet's tidy-ups seen so far (see `watchSheet`). */
  private tidies = 0;
  private warmed = '';
  /** The sheet's detail when the ride stopped (see `watchSheet`); null while it moves. */
  private detailBeforePause: number | null = null;
  private readonly sheetWatch = new SheetWatch();
  /** Sheets made so far: a new one holds nothing, whatever the old one's count of wipes. */
  private sheets = 0;
  /** Paint colours (road markings) in the current light, by their colour by day. */
  private readonly paints = new Map<string, string>();
  /** What lines the road, in the current light. */
  private roadsideColours?: RoadsideColours;
  private landShade?: string;
  private landGlow?: string;
  /** The farther pole already drawn, to string the wires to the next one. */
  private lastPole: { d: number; arms: number[] } | null = null;
  /** The ground's fills, collected strip by strip and painted together. */
  private readonly ground = new FillBatch(GROUND_LAYERS);
  /** The land that stands higher than the road; null in the plainest picture, which is flat. */
  private land: RaisedLand | null = null;
  private readonly raisedLand = new RaisedLand();

  /** Colours of the structures in the light and the haze (see `builtScene`). */
  private readonly builtPaints = new Map<string, string>();
  private builtHaze = '';
  /** This frame's vault around the lens is drawn after the rest (see `tunnelView`). */
  private vaultLater = false;

  constructor(readonly canvas: Surface) {
    const ctx = context2d(canvas, true);
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.backcloth = new Backcloth(ctx, canvas);
  }

  /**
   * Sizes the canvas. Setting a canvas's size clears it: call this right before `draw`, in
   * the same frame, or the stage shows a blank one. The picture is at its new size at once,
   * with the drawings it has; those are made again for it once the size has held a moment
   * (see `settle`): a window being dragged sends a size per frame.
   */
  resize(width: number, height: number, dpr: number): void {
    if (!width || !height) return;
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.hazeBand = null;
    this.unsettled = true;
    this.fittedAt = performance.now();
  }

  /**
   * The cards over the picture reach `top` px down: grandma's words stay under them. Where
   * they span the whole sky down to `sky` px, the sun comes down from under them too.
   */
  setCover(top: number, sky = 0): void {
    this.coverTop = Math.max(0, top);
    this.coverSky = Math.max(0, sky);
  }

  /**
   * The light of the hour, named by `key`. At once (another ambiance picked, the first
   * frame): everything is painted and baked again for the next frame. `soft` (the hour
   * moving on during the ride, a small step: see `daylightAt`): the land takes the new
   * colours at once, the sky and hills fade into theirs once painted a step at a time, and
   * each drawing is inked again as it is needed, the one in the light before standing in.
   */
  setLight(light: Light, key = '', soft = false): void {
    if (light === this.light && key === this.lightKey) return;
    this.light = light;
    this.lightKey = key;
    this.relit(!soft);
  }

  /** The season of the ride (its colours: see `sketch-seasons`). */
  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    this.relit(true);
  }

  /** The light or the season changed; `all`: drop what was painted and baked in the old one. */
  private relit(all: boolean): void {
    this.hazeBand = null;
    this.rays = null;
    this.paints.clear();
    this.builtPaints.clear();
    this.roadsideColours = undefined;
    this.landShade = this.landGlow = undefined;
    this.lits.clear();
    if (!all) return;
    this.backcloth.drop();
    // Every drawing is baked in the light: bake them again in the new one.
    this.atlas.wipe();
  }

  /** The light and the season, as drawings and backdrops are named by them. */
  private get paintTag(): string {
    return `${this.lightKey}/${this.season}`;
  }

  /**
   * The browser lost the graphics memory and gave it back (a driver reset, a phone that
   * took it for another app): the canvas is blank and so is everything that was baked.
   */
  restore(): void {
    if (!this.width) return;
    this.atlas.release();
    this.atlas = new Atlas(atlasSide(this.width, this.height, this.dpr));
    this.sprites = new SpriteCache(this.atlas, this.dpr);
    this.riders = new RiderStamps(this.atlas, this.dpr);
    this.tidies = 0;
    this.sheets++;
    this.backcloth.drop();
    this.hazeBand = null;
    this.unsettled = true;
  }

  /**
   * The drawings follow the picture to its new size or sharpness: the sheet grows or shrinks,
   * and what is on it is inked again at the new size a few drawings at a time, the old ones
   * standing in meanwhile. Inking it all in one frame froze the ride for a quarter of a
   * second at every change of quality.
   */
  private settle(): void {
    const { width, height, dpr } = this;
    this.unsettled = false;
    this.atlas.resize(atlasSide(width, height, dpr));
    if (this.sprites.setResolution(dpr)) this.mixedSince = performance.now();
    this.sprites.setScreen(height);
    this.riders.setResolution(dpr);
    this.riders.setAnchor(focalPx(width, height) / NEAREST_BACK_M);
    this.detailBeforePause = null;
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
   * light, the lettering font just arrived) the frame is drawn again until every
   * drawing it needs is inked at its own size: the ride opens on a finished picture (behind
   * the loading screen for the first one), where it used to show a second or two of soft
   * stand-ins and slow frames while the drawings came a few at a time.
   */
  draw(f: SketchFrame): void {
    if (!this.width || !this.height || !f.course.length) return;
    const sheet = `${this.sheets}.${this.atlas.wipes}`;
    const key = `${f.course.id}|${sheet}|${f.outfits}`;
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
    const now = performance.now();
    if (this.unsettled && (cold || now - this.fittedAt >= SETTLE_MS)) this.settle();
    this.wet = wetness(f);
    // The country under the wheels sets the sky, the hills and the air.
    const here = lookAt(f.course, f.riderD);
    const look = this.lit(here);
    // Between two regions the ground changes colour every few hundred metres, but the sky
    // and the hills are those of the nearer one: painting them again at every shade stalled
    // the ride eight times a crossing. They change once, halfway, one fading into the other.
    const land = here.land ?? here;
    const next = nextLand(f.course, f.riderD, land);
    this.backcloth.prepare(
      {
        width: W,
        height: H,
        dpr,
        light: this.light,
        lightKey: this.paintTag,
        sunX: this.sunX() / W,
        land: this.lit(land),
        next: next && this.lit(next),
        paper: this.detail.extras,
        steady: !this.unsettled,
      },
      now,
    );
    this.sprites.setLight(this.light, this.paintTag, this.season);
    this.riders.setLight(this.light, this.paintTag);
    this.sprites.beginFrame();
    this.plates.length = 0;
    this.riders.beginFrame();
    // Every pedal position ready before the first frame (and after the sheet was wiped).
    if (cold) this.riders.prewarm(f.outfits);
    const cam = this.camera(f);
    const slices = projectRoad(cam);
    const horizon = H * cam.pose.horizon;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    // Deep in a tunnel, the world is painted only where it shows: its floor, its far end.
    const sheltered = inTunnel(f.course, f.riderD - f.pose.back);
    const camD = f.riderD - f.pose.back;
    const tunnel = sheltered
      ? tunnelView(
          this.builtScene(f, cam, slices, camD, slices[slices.length - 1]?.d ?? camD, look),
        )
      : null;
    this.vaultLater = !!tunnel;
    if (tunnel) {
      ctx.save();
      tunnel.clip();
    }
    // The land between the horizon and the farthest strip; the strips cover all below it.
    const farthest = slices.reduce((top, sl) => Math.min(top, sl.y), H);
    ctx.fillStyle = farGround(look);
    ctx.fillRect(0, horizon - 2, W, Math.max(0, Math.min(H, farthest + 2) - horizon + 2));
    this.backcloth.drawSky(horizon, now);
    this.drawSky(f, horizon, here);
    this.drawRoad(f, slices, cam, look);
    if (tunnel) {
      ctx.restore();
      tunnel.draw();
    }
    if (!f.calm) drawSpeedStreaks(ctx, W, H, W / 2, horizon, f.time, streakIntensity(f));
    this.drawActors(f, cam, slices, now);
    // In a tunnel, no sun, no rain, nothing drifting in the air.
    if (!sheltered) {
      if (this.detail.extras) this.drawSunRays(f, horizon, here);
      drawAmbient(ctx, W, H, horizon, f.time, look, this.detail.extras);
      drawWeather(ctx, f, W, H, horizon, f.calm);
    }
    if (this.detail.extras) this.backcloth.drawPaper(W, H);
    this.watchSheet(f.paused);
  }

  /**
   * Where the sun is drawn, CSS px from the left: where the hour puts it, but never under the
   * dials at either side of a wide screen (at dusk it sat half behind the map).
   */
  private sunX(): number {
    const { width: W, height: H } = this;
    const x = W * (this.light.sun?.x ?? 0.5);
    const reach = hudSide(W) + Math.min(W, H) * SUN_SIZE * 0.55;
    return reach * 2 < W ? Math.min(W - reach, Math.max(reach, x)) : x;
  }

  /** A look's colours as the current light shows them. */
  private lit(base: Look): Look {
    const name = this.wet ? `${base.key}|wet${this.wet}` : base.key;
    const cached = this.lits.get(name);
    if (cached) return cached;
    const { light, season, wet } = this;
    // The season first (it changes the greens), then the hour's light, then the rain.
    const l = (c: string, salt = 0) => lit(seasonColour(c, season, salt), light);
    const soak = (c: string, k: number) => (wet ? mix(c, WET_SHADE, k * wet) : c);
    const land = (c: string, i: number) => soak(l(c, i), WET_LAND);
    const look: Look = {
      ...base,
      open: base.open.map(land),
      slopes: base.slopes.map(land),
      rock: base.rock.map(land),
      snow: base.snow.map(l),
      verge: soak(l(base.verge, 2), WET_VERGE),
      road: soak(l(base.road), WET_ROAD),
      cobble: soak(l(base.cobble), WET_ROAD * 0.85),
      haze: l(base.haze),
      hedge: base.hedge && soak(l(base.hedge, 1), WET_LAND),
      hills: {
        ...base.hills,
        far: l(base.hills.far),
        mid: l(base.hills.mid, 2),
        near: l(base.hills.near, 2),
      },
      water: base.water && {
        ...base.water,
        color: l(base.water.color),
        shore: l(base.water.shore),
      },
      rows: base.rows && { ...base.rows, colors: base.rows.colors.map(l) },
      particles: seasonParticles(base, season),
    };
    if (this.lits.size > 64) this.lits.clear();
    this.lits.set(name, look);
    return look;
  }

  /**
   * The hills mirrored in a sea that runs to the horizon beside the road: on the water's
   * side of the road's vanishing point, under the horizon, as long as the land runs flat to
   * it (a crest ahead hides the sea). Over the ground just painted, under all that stands.
   */
  private drawSeaReflection(slices: readonly Slice[], cam: Camera, look: Look): void {
    const water = look.water;
    if (!water || water.to !== null) return;
    let top = slices[0];
    for (const sl of slices) if (sl.y < top.y) top = sl;
    const horizon = this.height * cam.pose.horizon;
    if (!top || top.z < SEA_SEEN_M || top.y - horizon > 3) return;
    // The panorama's foot is hidden under the farthest land: the hills meet the water there.
    const axis = Math.max(horizon, top.y);
    const deep = this.height * PANORAMA_DEEP * SEA_SQUASH;
    // The water's near edge, from the horizon down: where the shore ends, `from` metres out.
    let low = top;
    for (const sl of slices) if (sl.y <= axis + deep && sl.y > low.y) low = sl;
    const side = water.side;
    const edge = (sl: Slice) => sl.x + side * water.from * sl.s;
    const y1 = axis + deep;
    // Carried on in a straight line to the bottom of the reflection.
    const k = low.y > top.y ? (edge(low) - edge(top)) / (low.y - top.y) : 0;
    const x1 = edge(top) + k * (y1 - top.y);
    const far = side > 0 ? this.width : 0;
    const fade = fadeOut(top.z, SEA_SEEN_M, SEA_SEEN_M * 2);
    this.backcloth.drawReflection(
      this.drift,
      horizon,
      axis,
      [edge(top), axis, x1, y1, far, y1, far, axis],
      SEA_SQUASH,
      SEA_REFLECTION * (1 - fade) * (1 - this.wet * 0.6),
    );
  }

  /**
   * A low sun's rays: a few long, pale shafts fanning down from it over the land, slowly
   * turning. One fill of a cached gradient through a handful of thin wedges: never a layer
   * over the whole picture.
   */
  private drawSunRays(f: SketchFrame, horizon: number, here: Look): void {
    const { ctx, width: W, height: H, light } = this;
    if (!light.sun || light.sun.y < 0.26 || here.airless || here.particles?.bubbles) return;
    const veil = Math.max(here.sunVeil ?? 0, this.wet * 1.5);
    if (veil >= 0.9) return;
    const lift = horizon - H * 0.4;
    const x = this.sunX();
    const { y, size } = sunPlace(
      H * light.sun.y + lift,
      Math.min(W, H) * SUN_SIZE,
      this.coverSky,
      horizon,
    );
    // Long enough to cross the far land, fading out before the road near the riders.
    const reach = Math.max(horizon - y, 0) + H * 0.32;
    const key = `${Math.round(x)}|${Math.round(y)}|${Math.round(reach)}|${light.sunColor}`;
    if (this.rays?.key !== key) {
      const g = ctx.createRadialGradient(x, y, size * 0.3, x, y, reach);
      g.addColorStop(0, rgba(light.sunColor, 0.3));
      g.addColorStop(0.4, rgba(light.sunColor, 0.1));
      g.addColorStop(1, rgba(light.sunColor, 0));
      this.rays = { key, fill: g };
    }
    const time = f.calm ? 0 : f.time;
    ctx.beginPath();
    for (let i = 0; i < SUN_RAYS; i++) {
      // Fanning down and away from the sun, toward the middle of the picture.
      const toward = x > W / 2 ? -1 : 1;
      const a = Math.PI / 2 + toward * (0.25 + i * 0.32) + Math.sin(time * 0.05 + i * 1.7) * 0.05;
      const half = 0.018 + hash(i * 7 + 3) * 0.02;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - half) * reach, y + Math.sin(a - half) * reach);
      ctx.lineTo(x + Math.cos(a + half) * reach, y + Math.sin(a + half) * reach);
      ctx.closePath();
    }
    ctx.globalAlpha = (1 - veil) * (0.75 + Math.sin(time * 0.13) * 0.25);
    ctx.fillStyle = this.rays.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /**
   * The haze over the farthest fields: the land melts into the air where it meets the sky.
   * It lies on the land's own skyline, and only on a far one: laid at the horizon's height
   * whatever the ground did, it was a pale band right across the hill being climbed.
   */
  private drawHaze(slices: readonly Slice[], look: Look): void {
    const { ctx, width: W, height: H } = this;
    let top = slices[0];
    for (const sl of slices) if (sl.y < top.y) top = sl;
    if (!top) return;
    const far = 1 - fadeOut(top.z, HAZE_FROM_M[0], HAZE_FROM_M[1]);
    if (far <= 0.01) return;
    const horizon = Math.round(top.y * 2) / 2;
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
    ctx.globalAlpha = far;
    ctx.fillStyle = this.hazeBand.fill;
    ctx.fillRect(0, horizon - 2, W, depth + 2);
    ctx.globalAlpha = 1;
  }

  /**
   * How fine the largest drawings are inked follows the room on the sheet (see `SheetWatch`).
   * A stopped ride is traced again and again, three drawings where a moving one needs one:
   * what that costs in detail is given back when the ride moves on.
   */
  private watchSheet(paused: boolean): void {
    const now = performance.now();
    if (paused) this.detailBeforePause ??= this.sprites.detail;
    else if (this.detailBeforePause !== null) {
      this.sprites.detail = this.detailBeforePause;
      this.detailBeforePause = null;
    }
    const tidied = this.atlas.tidies !== this.tidies;
    this.tidies = this.atlas.tidies;
    const mixed = now - this.mixedSince < MIXED_SHEET_MS;
    const step = this.sheetWatch.step(now, tidied, this.atlas.crowded && !mixed, paused);
    if (step === 'coarser') this.sprites.coarser();
    else if (step === 'finer' && !this.sprites.finer()) this.sheetWatch.atFinest();
  }

  private camera(f: SketchFrame): Camera {
    const { width, height } = this;
    const { course, riderD, camY } = f;
    // Looking up a wall, everything sits lower on the screen (see `tiltFor`).
    const horizon = f.pose.horizon + (f.tilt * focalPx(width, height)) / height;
    const pose = { ...f.pose, horizon };
    return { course, riderD, camY, pose, width, height, drawM: this.detail.drawM };
  }

  private drawSky(f: SketchFrame, horizon: number, here: Look): void {
    const { ctx, width: W, height: H, light } = this;
    const { time, boil } = f;
    // A full turn of the road scrolls the whole panorama once: a loop closes on itself.
    const turn = -(f.heading / (Math.PI * 2)) * PANORAMA_W;
    const drift = ((turn % PANORAMA_W) + PANORAMA_W) % PANORAMA_W;
    this.drift = drift;
    const lift = horizon - H * 0.4;
    const veil = here.sunVeil ?? 0;
    // A shower hides the sun for as long as it lasts.
    const shower = f.events.reduce(
      (most, e) => (e.kind === 'rain' ? Math.max(most, presence(e.progress)) : most),
      0,
    );
    const hidden = Math.max(veil, shower * 0.85);
    if (light.sun && hidden < 0.95) {
      ctx.globalAlpha = 1 - hidden;
      const x = this.sunX();
      const { y, size } = sunPlace(
        H * light.sun.y + lift,
        Math.min(W, H) * SUN_SIZE,
        this.coverSky,
        horizon,
      );
      const low = light.sun.y >= 0.3;
      // Over the desert, when the sun is low, it has a twin.
      if (low && here.skyline === 'buttes') {
        const twin = this.sprites.get('sun', size * 0.62, boil, TWIN_SUN);
        if (twin) this.sprites.stamp(ctx, twin, x - size * 0.95, y - size * 0.22);
      }
      // Without air nothing glows around it: a bare disc in a black sky.
      const sun = this.sprites.get(here.airless ? 'sunbare' : 'sun', size, boil, light.sunColor);
      if (sun) this.sprites.stamp(ctx, sun, x, y);
      if (low && !hidden)
        drawFlyingBike(ctx, W, H * 0.13 + lift * 0.3, Math.min(W, H) * 0.05, time);
      ctx.globalAlpha = 1;
    }
    // Clouds thin out where the sun is veiled (under the sea there are none), and need air.
    ctx.globalAlpha = 0.85 * (1 - veil);
    const clouds = here.airless
      ? 0
      : Math.min(light.clouds + 2, Math.round(light.clouds * (here.cloudiness ?? 1)));
    for (let i = 0; i < clouds; i++) {
      const span = W + 260;
      const px = 34 + ((i * 37) % 26);
      const x =
        ((((0.15 + i * 0.37) * W + time * (4 + i * 2) + drift * 0.25) % span) + span) % span;
      const st = this.sprites.get('cloud', px, boil);
      if (st)
        this.sprites.stamp(ctx, st, x - 130, H * (0.08 + ((i * 5) % 3) * 0.06) + px * 0.6 + lift);
    }
    // The full landscape: a second band of clouds, small and slow, low over the far hills.
    const farClouds =
      this.detail.rich && clouds ? Math.round(FAR_CLOUDS * Math.min(1.5, here.cloudiness ?? 1)) : 0;
    for (let i = 0; i < farClouds; i++) {
      // No two alike, nor in a row: each has its size, its height and its pace.
      const span = W + 200;
      const px = 13 + hash(i * 31 + 5) * 24;
      const pace = 0.7 + hash(i * 17 + 3) * 1.1;
      const x = (((hash(i * 7 + 1) * span + time * pace + drift * 0.6) % span) + span) % span;
      const st = this.sprites.get('cloud', px, boil);
      if (!st) continue;
      ctx.globalAlpha = (0.4 + hash(i * 13) * 0.25) * (1 - veil);
      this.sprites.stamp(ctx, st, x - 100, horizon - H * (0.07 + hash(i * 11 + 2) * 0.16));
    }
    ctx.globalAlpha = 0.85 * (1 - veil);
    // No birds under the sea, nor where there is no air.
    if (!here.particles?.bubbles && !here.airless) drawBirds(ctx, W, H, time, drift, here.birds);
    ctx.globalAlpha = 1;
    this.backcloth.drawPanorama(drift, horizon);
  }

  private drawRoad(f: SketchFrame, slices: Slice[], cam: Camera, look: Look): void {
    const { ctx, detail } = this;
    const screen: Screen = {
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      drawM: detail.drawM,
      time: f.time,
      rich: detail.rich,
      // Clouds' shadows cross the land in the sun; not under a grey sky or in a shower.
      cloudShadows:
        this.light.sun && !look.airless && !look.particles?.bubbles
          ? (1 - (look.sunVeil ?? 0)) * (1 - Math.min(1, this.wet * 2))
          : 0,
    };
    // 1. The ground, far to near: each strip is opaque and hides what is beyond a crest.
    // Strips side by side on screen are painted together, a fill per colour; a strip partly
    // behind nearer ground is painted before those that cover it.
    const ground = this.ground;
    const land = (this.land = detail.extras ? this.raisedLand : null);
    land?.prepare(f.course, slices, screen, {
      lookAt: (d) => this.lit(lookAt(f.course, d)),
      shade: (this.landShade ??= lit(LAND_SHADE, this.light)),
      glow: (this.landGlow ??= lit(LAND_GLOW, this.light)),
    });
    for (let i = slices.length - 1; i > 0; i--) {
      const far = slices[i];
      const near = slices[i - 1];
      if (far.y >= far.clip) continue;
      const there = groundLook(f.course, far.d, lookAt(f.course, far.d));
      drawGround(ground, far, near, screen, this.lit(there), land?.raised(i));
      if (near.y > far.clip + 1) ground.flush(ctx);
    }
    ground.flush(ctx);
    this.drawHaze(slices, look);
    // Over the haze: under it the mirrored hills were lost in the mist at the horizon.
    if (detail.extras) this.drawSeaReflection(slices, cam, look);
    // 2. The lines on it, each in one piece from the horizon down.
    const runs = visibleRuns(slices);
    if (detail.extras && look.furrows && !look.rows) drawFurrows(ctx, runs, look);
    drawCobbles(ctx, cam, slices);
    // Each region's road: its surface, its paint (the look of each place, not the rider's).
    const surfaceAt = (d: number) => lookAt(f.course, d).surface ?? 'paved';
    drawSlabs(ctx, cam, slices, runs, (d) => surfaceAt(d) === 'slabs');
    drawEdges(ctx, runs, f.worldBoil, (d) => {
      const s = surfaceAt(d);
      return s === 'track' || s === 'snow';
    });
    const paintAt: PaintAt = (d) => {
      const m = lookAt(f.course, d).markings ?? WHITE_DASHES;
      return { centre: m.centre, paint: this.markingPaint(m.paint), edges: !!m.edges };
    };
    drawSolidLines(ctx, runs, paintAt);
    drawCentreLine(ctx, cam, slices, f.worldBoil, paintAt);
    this.drawBranches(f, cam, slices);
    // 3. The land that stands higher than the road, over all of that.
    land?.paintAll(ctx);
    // 4. What stands on the ground, far to near, each where it really is on the road.
    const items = f.course.scenery;
    const camD = f.riderD - f.pose.back;
    const endD = slices[slices.length - 1]?.d ?? camD;
    this.lastPole = null;
    let prevPost: RoadPoint | null = null;
    let prevKind: Roadside | null = null;
    let si = firstAfter(items, endD) - 1;
    // Tunnels, bridges, houses: painted far to near among the drawings by the road.
    const pieces = builtPieces(this.builtScene(f, cam, slices, camD, endD, look));
    let pi = 0;
    const drawFrom = (d: number) => {
      for (;;) {
        const item = si >= 0 && items[si].d >= d ? items[si] : null;
        const piece: Piece | null = pi < pieces.length && pieces[pi].d >= d ? pieces[pi] : null;
        if (piece && (!item || piece.d >= item.d)) {
          piece.draw();
          pi++;
        } else if (item) {
          this.drawItem(f, item, cam, slices);
          si--;
        } else break;
      }
    };
    const vergeFrom = Math.min(endD, camD + Math.max(GRASS_GONE_M, FENCE_GONE_M));
    // The verge grass bends with the wind and stirs in the breeze.
    const wind = windNow(f.events, f.time);
    const lean = (side: number, k: number) => bladeLean(wind, side, f.time, k, f.calm);
    for (
      let d = Math.floor(vergeFrom / VERGE_STEP_M) * VERGE_STEP_M;
      d > camD + 1;
      d -= VERGE_STEP_M
    ) {
      drawFrom(d);
      if (!detail.extras || builtOver(f.course, d)) continue;
      const p = placeOnRoad(cam, d);
      const shown = p.y < clipFor(slices, d);
      const open = terrainAt(f.course, d) === Terrain.Open;
      const there = this.lit(lookAt(f.course, d));
      const mouth = (lateral: number) => onSideRoad(f.course, d, lateral, 1);
      const verge = ROAD_HALF_M + 1;
      // Pebbles lie on bare rock and on the Moon too; grass needs soil and air.
      const grassy =
        there.tufts === 'stones'
          ? terrainAt(f.course, d) < Terrain.Snow
          : terrainAt(f.course, d) < Terrain.Rock && !there.airless;
      if (shown && grassy && !mouth(verge) && !mouth(-verge)) {
        drawGrass(ctx, p, d, there, false, lean);
        if (detail.rich) drawGrass(ctx, p, d, there, true, lean);
      }
      const kind = there.roadside ?? (there.fence ? 'fence' : null);
      // Far away a wall or a barrier skips every other post: the stretch spans two steps.
      const coarse = kind && kind !== 'fence' && kind !== 'snowpoles' && p.z > ROADSIDE_COARSE_M;
      if (coarse && Math.round(d / VERGE_STEP_M) % 2 && prevKind === kind && prevPost) continue;
      const post = shown && kind && this.lined(f, kind, d, open, mouth, p.z) ? p : null;
      if (post && kind === 'fence')
        drawFencePost(ctx, post, d, prevKind === kind ? prevPost : null);
      else if (post && kind && kind !== 'fence') {
        this.roadsideColours ??= {
          stone: lit(ROADSIDE_COLOURS.stone, this.light),
          steel: lit(ROADSIDE_COLOURS.steel, this.light),
          tip: lit(ROADSIDE_COLOURS.tip, this.light),
        };
        const prev = prevKind === kind ? prevPost : null;
        drawRoadside(ctx, kind, post, d, prev, there, this.roadsideColours);
      }
      prevPost = post;
      prevKind = kind;
    }
    drawFrom(camD + 1);
    ctx.globalAlpha = 1;
  }

  /** The paint of the words on the road, in the light of the hour. */
  private paintColour(): string {
    return this.markingPaint('#f4f1e8');
  }

  /**
   * Breath in the cold, sweat on a hard effort in the summer heat, by the rider standing at
   * (x, y). Not on the plainest picture: the few specks are trimmings.
   */
  private drawEffort(f: SketchFrame, d: number, x: number, y: number, s: number): void {
    if (!this.detail.extras || f.calm) return;
    const look = lookAt(f.course, d);
    const cold =
      look.surface === 'snow' ||
      (look.particles?.snow ?? 0) > 0 ||
      terrainAt(f.course, d) >= Terrain.Snow;
    const hard = Math.max(f.effort, f.intensity);
    if (cold) drawBreath(this.ctx, x, y, s, f.time, hard, -1);
    else if (this.season === 'summer' && !look.airless && hard > SWEAT_FROM)
      drawSweat(this.ctx, x, y, s, f.time, (hard - SWEAT_FROM) / 0.3);
  }

  /** What the structures along the road need to be drawn (see `sketch-built`). */
  private builtScene(
    f: SketchFrame,
    cam: Camera,
    slices: Slice[],
    camD: number,
    endD: number,
    look: Look,
  ): BuiltScene {
    if (this.builtHaze !== look.haze) {
      this.builtPaints.clear();
      this.builtHaze = look.haze;
    }
    return {
      ctx: this.ctx,
      cam,
      course: f.course,
      camD,
      endD,
      time: f.time,
      lookAt: (d) => this.lit(lookAt(f.course, d)),
      paint: (colour, z) => {
        const step = Math.round((1 - this.hazeAt(z)) * 10);
        const key = `${colour}|${step}`;
        let shown = this.builtPaints.get(key);
        if (!shown) {
          if (this.builtPaints.size > 600) this.builtPaints.clear();
          const haze = step / 10;
          shown = mix(lit(colour, this.light), look.haze, haze * 0.85);
          this.builtPaints.set(key, shown);
        }
        return shown;
      },
      haze: (z) => this.hazeAt(z),
      crest: (d, footY, draw) => {
        const clip = clipFor(slices, d);
        if (d - camD < CREST_FREE_M) draw();
        else this.behindCrest(footY, clip, draw);
      },
      extras: this.detail.extras,
      vaultLater: this.vaultLater,
    };
  }

  /** A road marking's colour in the light of the hour. */
  private markingPaint(colour: string): string {
    let shown = this.paints.get(colour);
    if (!shown) this.paints.set(colour, (shown = lit(colour, this.light)));
    return shown;
  }

  /**
   * True when what lines the road (`kind`) stands at road distance `d`: a fence and a wall
   * along the open fields, with gaps; a crash barrier all along; snow poles every few steps.
   * Never across the mouth of a side road.
   */
  private lined(
    f: SketchFrame,
    kind: Roadside,
    d: number,
    open: boolean,
    mouth: (lateral: number) => boolean,
    z: number,
  ): boolean {
    const lat = ROADSIDE_LATERAL_M[kind];
    const step = Math.round(d / VERGE_STEP_M);
    if (kind !== 'fence' && z > ROADSIDE_GONE_M) return false;
    if (kind === 'snowpoles') return step % SNOWPOLE_STEPS === 0 && !mouth(lat) && !mouth(-lat);
    if (mouth(lat)) return false;
    if (kind === 'barrier') return terrainAt(f.course, d) < Terrain.Snow;
    // A wall runs on for long stretches, over rock too: it is built of it.
    if (kind === 'wall') return terrainAt(f.course, d) < Terrain.Snow && wallAt(d);
    return open && fenceAt(d);
  }

  /** How much a drawing at depth `z` shows: hazier far away, fading in at the far end. */
  private hazeAt(z: number): number {
    const drawM = this.detail.drawM;
    return Math.max(0.35, 1 - z / drawM) * fadeOut(z, drawM * 0.85, drawM);
  }

  /**
   * How much is left of a drawing `z` metres from the lens and `px` tall, inked at `sharp` px
   * at the most (see `LENS_FADE_M`).
   */
  private lensFade(z: number, px: number, sharp: number): number {
    const near = 1 - fadeOut(z, LENS_FADE_M[0], LENS_FADE_M[1]);
    const tall = fadeOut(px / this.height, TOO_TALL, FAR_TOO_TALL);
    const soft = fadeOut(px / sharp, TOO_SOFT, FAR_TOO_SOFT);
    return Math.min(near, tall, soft);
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
    if (p.rich && !this.detail.rich) return;
    const foot = placeOnRoad(cam, p.d);
    const ground = this.land
      ? landAt(f.course, p.d, p.lateral) * landGrown(foot.z, this.detail.drawM)
      : 0;
    const up = (p.lift ?? 0) + ground;
    const sl = up ? { ...foot, y: foot.y - up * foot.s } : foot;
    if (sl.z < NEAREST_DOODLE_M) return;
    // Behind a crest of the road or a hill beside it, only what stands above them shows.
    const hill = this.land?.topAt(sl.x + p.lateral * sl.s, p.d) ?? Infinity;
    const clip = Math.min(clipFor(slices, p.d), hill);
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
      const W = this.width;
      const x = sl.x + p.lateral * sl.s;
      // The plate stops short of the dials; the post fades out before it goes under them.
      const edge = W - hudSide(W);
      const room = Math.min(1, Math.max(0, (edge - x) / (W * SIGN_EDGE_FADE)));
      const near = 1 - fadeOut(sl.z, SIGN_FADE_M[0], SIGN_FADE_M[1]);
      ctx.globalAlpha = haze * fadeOut(sl.z, 260, 320) * Math.min(near, room);
      const shown = ctx.globalAlpha;
      if (shown > 0.01)
        this.behindCrest(sl.y, clip, () => {
          const plate = drawSignpost(ctx, x, sl.y, sl.s, p.label ?? '', f.worldBoil, W, edge);
          // A plate that can be read: grandma's words step aside for it (see `bubbleDodge`).
          if (plate && shown > 0.3) this.plates.push(plate);
        });
      return;
    }
    if (!this.detail.extras && Math.abs(p.lateral) > LITE_LATERAL_M && p.kind !== 'peak') return;
    const x = sl.x + p.lateral * sl.s;
    const px = sl.s * spriteHeightM(p.kind) * p.size;
    // By its own top, not its foot's: a balloon floats over the crest that hides the ground.
    if (x + px < -50 || x - px > this.width + 50 || sl.y - px >= clip) return;
    // Fades in as it grows out of a speck, and out as it passes the lens.
    const reach = p.rich ? 'far' : Math.abs(p.lateral) > FIELD_FROM_M ? 'field' : 'road';
    const fade = this.lensFade(sl.z, px, this.sprites.sharpest(p.kind, reach));
    // The far fields thin out into the haze well before the horizon, the farthest from the
    // road first: all drawn, they pile up along the skyline as one dark hedge.
    const air = p.rich
      ? fadeOut(sl.z, FAR_SEEN_M[0], FAR_SEEN_M[1]) *
        (1 - FAR_PALE * Math.min(1, (Math.abs(p.lateral) - FAR_FROM_M) / (FAR_TO_M - FAR_FROM_M)))
      : 1;
    const alpha = haze * air * Math.min(1, Math.max(0, (px - 4) / 8)) * fade;
    if (alpha <= 0.01) return;
    const st = this.sprites.get(p.kind, px, f.worldBoil, p.color, reach);
    if (!st) return;
    ctx.globalAlpha = alpha;
    const lettered = !!p.label && px > 22;
    // A drawing alone is cut at the crest as it is copied (see `SpriteCache.stamp`).
    if (!lettered && p.kind !== 'windmill') {
      if (foot.y <= clip) this.sprites.stamp(ctx, st, x, sl.y);
      else if (clip > 0) this.sprites.stamp(ctx, st, x, sl.y, clip);
      return;
    }
    this.behindCrest(foot.y, clip, () => {
      this.sprites.stamp(ctx, st, x, sl.y);
      if (lettered) {
        ctx.font = `800 ${Math.round(px * 0.24)}px Inter, sans-serif`;
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.label ?? '', x, sl.y - px * 0.38);
      }
      if (p.kind === 'windmill')
        drawSails(ctx, x, sl.y - px * 0.7, px * 0.5, f.time * 1.1, f.worldBoil);
    });
  }

  /**
   * The roads the ride does not take at a junction: the first stretch of each, leaving the
   * road at its own angle. Drawn as the road itself is: a verge, the road's colour from the
   * main road's edge (the mouth is open, no line across it), sandy shoulders, both edges in
   * ink as thick as the main road's there, and an end that melts into the fields. It used to
   * be one flat polygon with a hairline along it.
   */
  private drawBranches(f: SketchFrame, cam: Camera, slices: Slice[]): void {
    const ctx = this.ctx;
    const camD = f.riderD - f.pose.back;
    for (const b of f.course.branches) {
      const z = b.d - camD;
      if (z < 4 || z > BRANCH_SEEN_M) continue;
      const reach = branchReach(b, z);
      if (!reach) continue;
      const look = this.lit(lookAt(f.course, b.d));
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      // `t` metres out along the side road, `lat` metres to the right of its middle.
      const at = (t: number, lat: number): BranchPoint => {
        const p = placeOnRoad(cam, b.d + t * cos - lat * sin);
        return { x: p.x + (t * sin + lat * cos) * p.s, y: p.y, s: p.s, t };
      };
      const edge = (lat: number, inset: number) => {
        const from = branchStart(b.angle, lat, inset);
        const ts = [from, ...BRANCH_STEPS_M.filter((t) => t > from + 1 && t < reach), reach];
        return ts.map((t) => at(t, lat));
      };
      const clip = clipFor(slices, b.d);
      const seen = this.hazeAt(z) * fadeOut(z, BRANCH_SEEN_M * 0.7, BRANCH_SEEN_M);
      const body = [...edge(-ROAD_HALF_M, 0.3), ...edge(ROAD_HALF_M, 0.3).reverse()];
      // The far end melts into the fields: solid up to here, gone at the end.
      const from = at(reach * 0.55, 0);
      const to = at(reach, 0);
      // (One cut short because it turns back toward the lens ends off the screen instead.)
      const whole = reach >= BRANCH_M;
      const melting = (color: string) => {
        if (!whole) return color;
        const g = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
        g.addColorStop(0, color);
        g.addColorStop(1, rgba(color, 0));
        return g;
      };
      const fill = (pts: readonly BranchPoint[], color: string) => {
        ctx.fillStyle = melting(color);
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
      };
      this.behindCrest(Math.max(...body.map((p) => p.y)), clip, () => {
        ctx.globalAlpha = seen;
        if (terrainAt(f.course, b.d) < Terrain.Rock) {
          const wide = ROAD_HALF_M + BRANCH_VERGE_M;
          fill([...edge(-wide, 0), ...edge(wide, 0).reverse()], look.verge);
        }
        fill(body, look.road);
        const sand = mix(look.road, look.verge, 0.35);
        for (const side of [-1, 1]) {
          const inner = edge(side * (ROAD_HALF_M - 0.12), 0.3);
          const outer = edge(side * (ROAD_HALF_M + 0.35), 0).reverse();
          ctx.globalAlpha = seen * 0.7;
          fill([...inner, ...outer], sand);
        }
        ctx.strokeStyle = INK;
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          const line = edge(side * ROAD_HALF_M, 0);
          for (let i = 1; i < line.length; i++) {
            const [p, q] = [line[i - 1], line[i]];
            const left = whole ? 1 - Math.min(1, Math.max(0, (q.t / reach - 0.55) / 0.45)) : 1;
            ctx.globalAlpha = seen * left;
            ctx.lineWidth = Math.min(3.4, Math.max(((p.s + q.s) / 2) * 0.055, 0.6));
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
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
    const fade = this.lensFade(sl.z, px, this.sprites.sharpest('pole'));
    // The far fields thin out into the haze well before the horizon, the farthest from the
    // road first: all drawn, they pile up along the skyline as one dark hedge.
    const air = p.rich
      ? fadeOut(sl.z, FAR_SEEN_M[0], FAR_SEEN_M[1]) *
        (1 - FAR_PALE * Math.min(1, (Math.abs(p.lateral) - FAR_FROM_M) / (FAR_TO_M - FAR_FROM_M)))
      : 1;
    const alpha = haze * air * Math.min(1, Math.max(0, (px - 4) / 8)) * fade;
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
  private drawActors(f: SketchFrame, cam: Camera, slices: Slice[], now: number): void {
    const { ctx, width: W } = this;
    const nearest = 1.5 - f.pose.back;
    // Stopped, the riders boil with the rest of the picture; riding, their pedalling does it.
    const boil = f.paused ? f.boil : null;
    const place = (ahead: number) => placeOnRoad(cam, f.riderD + ahead);
    const rider = (ahead: number, lateral: number, look: 'me' | 'grandma' | 'ghost') => () => {
      const p = place(ahead);
      const grandma = look === 'grandma';
      const ghost = look === 'ghost';
      const x = p.x + lateral * p.s;
      const d = f.riderD + ahead;
      const alpha =
        look === 'me' ? 1 : 1 - fadeOut(ahead + f.pose.back, RIDER_FADE_M[0], RIDER_FADE_M[1]);
      const riderLook = {
        grandma,
        crank: grandma ? f.grandmaCrank : f.crank,
        time: f.time,
        boosting: grandma && f.boosting,
        lean: leanAt(f.course, d, f.speed),
        boil,
        outfits: f.outfits,
        ghost,
        pose: look === 'me' ? f.riderPose : undefined,
      };
      // On a wet road the rider is mirrored in it, faintly, squashed under the wheels.
      if (this.wet && !ghost && this.detail.extras) {
        ctx.save();
        ctx.globalAlpha = alpha * WET_MIRROR * this.wet;
        ctx.translate(x, p.y);
        ctx.scale(1, -WET_MIRROR_SQUASH);
        ctx.translate(-x, -p.y);
        this.riders.draw(ctx, x, p.y, p.s, riderLook);
        ctx.restore();
      }
      ctx.globalAlpha = alpha;
      this.riders.draw(ctx, x, p.y, p.s, riderLook);
      if (!ghost && !f.calm) {
        const kick = kickedUp(f, d, this.wet);
        if (kick) drawKick(ctx, x, p.y, p.s, f.time + (grandma ? 3.7 : 0), f.speed, kick, alpha);
      }
      if (grandma) drawGrandmaMarks(ctx, f, x, p.y, p.s);
      if (look === 'me' && !f.paused && f.speed > 1) this.drawEffort(f, d, x, p.y, p.s);
      ctx.globalAlpha = 1;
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
    // No herd crosses the road in a tunnel.
    for (const a of eventActors(f))
      if (a.alpha > 0.02 && !featureAt(f.course, f.riderD + a.ahead, ['tunnel'], 4))
        queue.push({ ahead: a.ahead, draw: sprite(a) });
    const banner = f.banner;
    const arch = (p: { x: number; y: number; s: number }, label: string) =>
      drawArch(ctx, p.x, p.y, p.s, ROAD_HALF_M + 0.4, label, BANNER_COLOR, f.worldBoil);
    if (banner)
      queue.push({ ahead: banner.ahead, draw: () => arch(place(banner.ahead), banner.label) });
    queue.sort((a, b) => b.ahead - a.ahead);
    ctx.globalAlpha = 1;
    // The next block's target painted on the road past the banner: flat on the tarmac, under
    // everything that stands on it.
    if (banner?.paint) {
      const ahead = banner.ahead + PAINT_PAST_BANNER_M;
      if (ahead > nearest + 1) {
        const d = f.riderD + ahead;
        const p = place(ahead);
        const paint = () =>
          drawRoadPaint(ctx, p.x, p.y, p.s, banner.paint!, this.paintColour(), ROAD_HALF_M);
        if (ahead < CREST_FREE_M) paint();
        else this.behindCrest(p.y, clipFor(slices, d), paint);
      }
    }
    for (const item of queue) {
      if (item.ahead <= nearest) continue;
      // Whoever is ahead, over a crest, shows what the crest leaves of them.
      const d = f.riderD + item.ahead;
      if (item.ahead < CREST_FREE_M) item.draw();
      else {
        // Nor through the hillside a bend takes them behind.
        const p = placeOnRoad(cam, d);
        const land = this.land?.topAt(p.x, d) ?? Infinity;
        this.behindCrest(p.y, Math.min(clipFor(slices, d), land), item.draw);
      }
    }
    if (f.speech && f.grandmaGap > nearest) {
      const gm = place(f.grandmaGap);
      const hx = gm.x - RIDER_LATERAL_M * gm.s;
      const width = Math.min(380, W * 0.7);
      const { coverTop, bubbleShift: shift } = this;
      const box = drawBubble(
        ctx,
        hx,
        gm.y - 1.85 * gm.s,
        f.speech,
        width,
        W,
        f.boil,
        coverTop,
        shift,
      );
      // Her words slide aside for a signpost's plate, and back, in a fraction of a second
      // (on the wall clock: the ride's own time stands still while it is paused).
      const wanted = bubbleDodge(box, this.plates, W, shift);
      const dt = Math.min(0.1, Math.max(0, (now - this.bubbleAt) / 1000));
      this.bubbleShift += (wanted - shift) * Math.min(1, dt * 8);
    } else this.bubbleShift = 0;
    this.bubbleAt = now;
  }
}

/** A point of a side road on screen: `s` px per metre there, `t` metres out along it. */
interface BranchPoint {
  x: number;
  y: number;
  s: number;
  t: number;
}

/** A side road is sampled at these distances out, metres. */
const BRANCH_STEPS_M = [3, 6, 10, 15, 22, 32, 45, 58];
/** The grass verge along a side road, metres. */
const BRANCH_VERGE_M = 1.6;

/**
 * How far out along a side road its edge `lat` metres from its middle leaves the main road,
 * metres: where it crosses the main road's edge (`inset` metres inside it). Pure.
 */
export function branchStart(angle: number, lat: number, inset = 0): number {
  const sin = Math.sin(angle);
  // All but straight on: the two roads are one for a long way.
  if (Math.abs(sin) < 0.05) return 0;
  const side = sin > 0 ? 1 : -1;
  return Math.max(0, (side * (ROAD_HALF_M - inset) - lat * Math.cos(angle)) / sin);
}

/**
 * How far out a side road is drawn, metres, from a junction `z` metres ahead of the lens: all
 * of `BRANCH_M`, or less for one that turns back toward the camera (what would be behind the
 * lens is left out). 0: nothing of it to draw. Pure.
 */
export function branchReach(branch: Branch, z: number): number {
  const cos = Math.cos(branch.angle);
  const reach = cos < -0.05 ? Math.min(BRANCH_M, (z - 3) / -cos) : BRANCH_M;
  return reach > branchStart(branch.angle, 0) + 4 ? reach : 0;
}

/** The sun's height on screen, as a share of the screen's smaller side. */
const SUN_SIZE = 0.17;

/**
 * Where the sun stands (its foot at `y`) and how tall it is, px. Where cards span the sky
 * down to `sky` px (a phone), it comes down from under them: whole when there is room above
 * the `horizon`, else smaller (to 60 %) and a quarter of it behind the skyline. Pure.
 */
export function sunPlace(
  y: number,
  size: number,
  sky: number,
  horizon: number,
): { y: number; size: number } {
  if (sky <= 0 || y - size >= sky) return { y, size };
  const fit = Math.min(size, Math.max(size * 0.6, (horizon - sky) / 0.75));
  return { y: Math.max(y, Math.min(sky + fit, horizon + fit * 0.25)), size: fit };
}

/** How much of the right (and left) of a screen `width` CSS px wide the dials cover, px. */
function hudSide(width: number): number {
  return width > HUD_FROM_PX ? HUD_SIDE_PX : 0;
}

/** `#rrggbb` at opacity `alpha`. */
function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * The country whose sky and hills come next on this road, when its border is near enough to
 * start painting them; null when the land ahead is the one under the wheels.
 */
export function nextLand(course: Course, riderD: number, land: Look): Look | null {
  const zones = course.zones;
  let lo = 0;
  let hi = zones.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (zones[mid].from <= riderD) lo = mid;
    else hi = mid - 1;
  }
  for (let i = lo + 1; i < zones.length && zones[i].from <= riderD + NEXT_LAND_M; i++) {
    const look = course.looks[zones[i].look];
    const next = look.land ?? look;
    if (next.key !== land.key) return next;
  }
  return null;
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

/** How wet the land is, 0 to 1 in quarters: the strongest shower on now. */
function wetness(f: SketchFrame): number {
  const most = f.events.reduce(
    (m, e) => (e.kind === 'rain' ? Math.max(m, presence(e.progress)) : m),
    0,
  );
  return Math.round(most * 4) / 4;
}

/**
 * The air of the season over green country: a few leaves falling in autumn, petals in
 * spring. A region with its own (snow, bubbles, embers…) keeps it.
 */
function seasonParticles(base: Look, season: Season): Look['particles'] {
  const own = base.particles;
  if (season === 'summer' || base.airless) return own;
  if (own && Object.values(own).some((v) => (v ?? 0) > 0)) return own;
  const green = !!base.hedge || base.furrows || !!base.blooms;
  if (!green) return own;
  return season === 'autumn' ? { leaves: 0.3 } : { petals: 0.22 };
}

type Kick = 'dust' | 'grit' | 'snow' | 'spray';

/** What the wheels throw up where the road is `d`: null on dry tarmac or standing still. */
function kickedUp(f: SketchFrame, d: number, wet: number): Kick | null {
  if (f.speed < 2 || f.paused) return null;
  if (wet >= 0.5) return 'spray';
  if (cobbledAt(f.course, d)) return 'grit';
  const surface = lookAt(f.course, d).surface;
  if (surface === 'snow') return 'snow';
  if (surface === 'track') return 'dust';
  return null;
}

/**
 * Specks thrown up behind the rear wheel at (x, y), `s` px per metre: each rises and spreads
 * toward the camera and fades, placed from a hash of its number and the time (no state). In
 * three fills, nearest to farthest by how faded they are.
 */
function drawKick(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  time: number,
  speed: number,
  kick: Kick,
  alpha: number,
): void {
  const n = Math.min(KICK_SPECKS, Math.round(speed * 1.6));
  if (n <= 0 || s < 8) return;
  ctx.fillStyle = KICK_COLOURS[kick];
  const heavy = kick === 'spray' || kick === 'snow';
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    let any = false;
    for (let i = band; i < n; i += 3) {
      const rate = 1.4 + hash(i * 13 + 1) * 1.2;
      const t = (time * rate + hash(i * 7 + 5)) % 1;
      const side = hash(i * 3 + 2) - 0.5;
      const px = x + (side * 0.18 + side * t * (heavy ? 0.8 : 0.55)) * s;
      const py = y + t * 0.32 * s - Math.sin(t * Math.PI) * (heavy ? 0.28 : 0.18) * s;
      // Spray and snow are a fine mist, dust and grit a few coarser puffs.
      const r = (heavy ? 0.012 + t * 0.03 : 0.025 + t * 0.07) * s;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
      any = true;
    }
    if (!any) continue;
    ctx.globalAlpha = alpha * (heavy ? 0.45 : 0.42) * (1 - band * 0.28);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
}
