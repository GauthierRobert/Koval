/**
 * Browser side of the sketch benchmark (see run.mjs): rides a real road of the world with the
 * real renderer, frame after frame, and times each one. No game, no worker, no Angular: what
 * is measured is the picture alone.
 */
import { placeWonders } from '../../src/app/components/pages/live-session/grandma-game/gl/gl-wonders';
import { WorldRoute } from '../../src/app/components/pages/live-session/grandma-game/engine/world-route';
import type { Ambiance } from '../../src/app/components/pages/live-session/grandma-game/maps/ambiance';
import { REGION_STARTS } from '../../src/app/components/pages/live-session/grandma-game/maps/world/world-starts';
import {
  paintArt,
  parseArt,
} from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-art';
import {
  type Course,
  lookAt,
} from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import {
  INK,
  PAPER,
  Pen,
} from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-ink';
import { daylightAt } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-daylight';
import { LIGHTS } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-looks';
import {
  RiderPose,
  paintRider,
  shadowFor,
} from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-rider-art';
import { bakeColour } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-seasons';
import type { SpriteKind } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-sprites';
import type { Season } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-seasons';
import {
  QUALITY,
  QualityLevel,
  pixelRatioFor,
} from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-quality';
import { SketchRenderer } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-renderer';
import { buildCourse } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-route';
import { SketchWorld } from '../../src/app/components/pages/live-session/grandma-game/sketch/sketch-world';
import {
  findPlaces,
  townStyle,
} from '../../src/app/components/pages/live-session/grandma-game/gl/gl-places';
import {
  FLOCK_FLOATS,
  plantFlocks,
} from '../../src/app/components/pages/live-session/grandma-game/gl/gl-flocks';
import { BakeCache } from '../../src/app/components/pages/live-session/grandma-game/gl/gl-cache';
import {
  GlFrame,
  GlSketchRenderer,
  PrepareReport,
} from '../../src/app/components/pages/live-session/grandma-game/gl/gl-renderer';
import { showLoading } from './loading-screen';

export interface BenchSpec {
  region: keyof typeof REGION_STARTS;
  width: number;
  height: number;
  /** The screen's device pixels per CSS pixel. */
  dpr: number;
  quality: QualityLevel;
  ambiance: Ambiance;
  /** Frames timed, after `warmup` frames that are not. */
  frames: number;
  warmup: number;
  /** Riding speed, m/s, and the simulated frame rate. */
  speed: number;
  fps: number;
  /** Read a pixel back after each frame: the time then includes painting, not only recording. */
  raster: boolean;
  /**
   * Draw on a canvas that paints nothing: the time is the JavaScript of a frame alone
   * (geometry, loops, garbage), which is what a machine with a GPU spends on the game's thread.
   */
  hollow?: boolean;
  /** Count canvas calls instead of timing (counting slows the frames down). */
  count: boolean;
  /**
   * Layers left out, to see what each costs: `sky`, `panorama`, `paper`, `skyline` (sun,
   * clouds, birds and hills), `road` (ground, lines, verges and scenery), `items` (scenery
   * alone), `actors` (riders).
   */
  skip?: string[];
  /** Hand the last frame back as a picture. */
  shot?: boolean;
  /** Draw the scenery this many times (see `load`): how much more the picture could hold. */
  load?: number;
  /** The season's colours (default summer). */
  season?: Season;
  /** A shower on all the way (the road wet, rain falling). */
  rain?: boolean;
  /**
   * The workout's marks all the way: a block banner with the next
   * target painted past it every few hundred metres, a sprint (standing, sweating in summer)
   * and a tailwind bending the grass.
   */
  effort?: boolean;
  /** Minutes into the ride, for the light moving on (see `daylightAt`). */
  minutes?: number;
  /**
   * Start just before the first tunnel, bridge, village... the road comes to (a `FeatureKind`),
   * `before` metres short of it, when the frames begin: to look at one without riding to it.
   */
  feature?: string;
  before?: number;
  /** Start from this place instead of the region's own. */
  node?: string;
}

export interface BenchResult {
  /** Milliseconds per frame, in the order drawn. */
  ms: number[];
  /** Canvas calls per frame, by method (when counting). */
  calls: Record<string, number>;
  pixels: number;
  ratio: number;
  metres: number;
  /**
   * The sprite sheet at the end of the ride: its side (px), the drawings on it, how often it
   * filled up and was tidied, and how fine the largest drawings are still inked (6: nothing given up for lack of room).
   */
  sheet: { side: number; drawings: number; tidies: number; levels: number };
  /** The last frame as a PNG data URL (when `shot`). */
  png?: string;
  /** The WebGL prototype's loading (`prepare`), when asked. */
  prepare?: PrepareReport;
  /** The frames kept for `film`. */
  film?: string[];
  /** What frames had to wait for, ms (stages or horizons built on the frame), by kind. */
  waited?: Record<string, number[]>;
}

const SLIDE_M = 2500;
const COUNTED = [
  'drawImage',
  'fill',
  'stroke',
  'fillRect',
  'fillText',
  'clip',
  'save',
  'beginPath',
  'createLinearGradient',
] as const;

/** More of everything that stands along the road: `times` copies, spread sideways. */
function load(course: Course, times: number): Course {
  if (times <= 1) return course;
  const scenery = course.scenery.flatMap((p) =>
    p.kind === 'arch' || p.kind === 'sign' || p.kind === 'pole'
      ? [p]
      : Array.from({ length: times }, (_, i) => ({
          ...p,
          d: p.d + i * 1.7,
          lateral: p.lateral + Math.sign(p.lateral || 1) * i * 3.1,
        })),
  );
  scenery.sort((a, b) => a.d - b.d);
  return { ...course, scenery };
}

/**
 * A canvas whose context draws nothing: every method is empty, every property a plain field.
 * Only what the renderer reads back (text widths, gradients, patterns) is the real thing.
 */
function hollowCanvas(real: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = real.getContext('2d') as CanvasRenderingContext2D;
  const proto = CanvasRenderingContext2D.prototype;
  const fake: Record<string, unknown> = {};
  const kept = ['measureText', 'createLinearGradient', 'createRadialGradient', 'createPattern'];
  for (const name of Object.getOwnPropertyNames(proto)) {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (!d || name === 'constructor') continue;
    if (typeof d.value === 'function')
      fake[name] = kept.includes(name)
        ? (...a: unknown[]) => (d.value as (...x: unknown[]) => unknown).apply(ctx, a)
        : () => undefined;
    else if (name !== 'canvas') fake[name] = (ctx as unknown as Record<string, unknown>)[name];
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => fake,
    addEventListener: () => undefined,
  };
  fake['canvas'] = canvas;
  return canvas as unknown as HTMLCanvasElement;
}

/** The canvas whose calls are being counted, and the tally. */
let counting: { canvas: HTMLCanvasElement; calls: Record<string, number> } | null = null;
let wrapped = false;

/** Wraps the canvas methods once: every later call on the counted canvas is tallied. */
function countCalls(): void {
  if (wrapped) return;
  wrapped = true;
  const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
  for (const name of COUNTED) {
    const method = proto[name] as (...args: unknown[]) => unknown;
    proto[name] = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if (counting && this.canvas === counting.canvas)
        counting.calls[name] = (counting.calls[name] ?? 0) + 1;
      return method.apply(this, args);
    };
  }
}

function sheetOf(renderer: Record<string, unknown>): BenchResult['sheet'] {
  const atlas = renderer['atlas'] as { side: number; size: number; tidies: number };
  const sprites = renderer['sprites'] as { detail: number };
  return {
    side: atlas.side,
    drawings: atlas.size,
    tidies: atlas.tidies,
    levels: sprites.detail,
  };
}

export function run(spec: BenchSpec): BenchResult {
  const real = document.createElement('canvas');
  document.body.replaceChildren(real);
  const canvas = spec.hollow ? hollowCanvas(real) : real;
  const renderer = new SketchRenderer(canvas);
  const world = new SketchWorld();
  const tier = QUALITY[spec.quality];
  const ratio = pixelRatioFor(tier, spec.width, spec.height, spec.dpr);
  const day = daylightAt(spec.ambiance, (spec.minutes ?? 0) * 60);
  renderer.setLight(day.light, day.key);
  renderer.setSeason(spec.season ?? 'summer');
  renderer.resize(spec.width, spec.height, ratio);
  renderer.setDetail({ drawM: tier.drawM, extras: tier.extras, rich: tier.rich });

  const skip = new Set(spec.skip ?? []);
  const inner = renderer as unknown as Record<string, unknown>;
  const cloth = inner['backcloth'] as Record<string, unknown>;
  const none = () => undefined;
  if (skip.has('sky')) cloth['drawSky'] = none;
  if (skip.has('panorama')) cloth['drawPanorama'] = none;
  if (skip.has('paper')) cloth['drawPaper'] = none;
  if (skip.has('skyline')) inner['drawSky'] = none;
  if (skip.has('road')) inner['drawRoad'] = none;
  if (skip.has('items')) inner['drawItem'] = none;
  if (skip.has('actors')) inner['drawActors'] = none;

  const calls: Record<string, number> = {};
  counting = spec.count ? { canvas: real, calls } : null;
  if (spec.count) countCalls();

  const route = new WorldRoute({ node: spec.node ?? REGION_STARTS[spec.region] }, 7);
  const id = `bench-${spec.region}`;
  let riderD = 0;
  if (spec.feature) {
    // Ride ahead (without drawing) to the first one the road comes to.
    const warm = (spec.warmup * spec.speed) / spec.fps;
    for (let d = 0; d < 80000 && !riderD; d += 400) {
      route.update(d);
      for (const leg of route.heldLegs)
        for (const f of leg.features)
          if (f.kind === spec.feature && leg.start + f.from > d + 200 && !riderD)
            riderD = Math.max(0, leg.start + f.from - (spec.before ?? 30) - warm);
    }
    route.update(riderD);
  }
  let version = -1;
  let course: Course | null = null;
  const ctx = real.getContext('2d') as CanvasRenderingContext2D;
  const ms: number[] = [];
  const total = spec.warmup + spec.frames;
  // The renderer's own clock (which drawings were used lately, when to tidy the sheet) is
  // the ride's, not the bench's: frames come faster or slower here than on a real ride, and
  // the sheet would fill up as on no real ride. Frame times are still read off the real one.
  const clock = performance.now.bind(performance);
  let at = 0;
  performance.now = () => at;
  for (let i = 0; i < total; i++) {
    at = 1_000_000 + (i * 1000) / spec.fps;
    riderD += spec.speed / spec.fps;
    route.update(riderD);
    if (!course || route.version !== version || riderD - course.origin > SLIDE_M) {
      course = load(buildCourse(id, route, riderD, { start: 'START' }, course), spec.load ?? 1);
      version = route.version;
      world.setCourse(course);
    }
    world.setState({
      at,
      riderD,
      speed: spec.speed,
      grandmaLead: 6 + Math.sin(i / 90) * 4,
      leadRate: 0,
      ghostGap: 14,
      cadence: 88,
      effort: spec.effort ? 1.3 : 1,
      intensity: spec.effort ? 1.6 : 0,
      boosting: false,
      paused: false,
      speech: null,
      banner: spec.effort ? benchBanner(riderD) : null,
      events: [
        ...(spec.rain ? [{ id: 1, kind: 'rain' as const, progress: 0.5 }] : []),
        ...(spec.effort ? [{ id: 2, kind: 'tailwind' as const, progress: 0.5 }] : []),
      ],
      surface: 1,
    });
    const view = world.view(at);
    if (!view) continue;
    if (i === spec.warmup) for (const k of Object.keys(calls)) delete calls[k];
    const t0 = clock();
    renderer.draw({
      ...view,
      boil: Math.floor((i / spec.fps) * 5) % 3,
      worldBoil: 0,
      outfits: 0,
      calm: false,
    });
    if (spec.raster && !spec.hollow) ctx.getImageData(0, 0, 1, 1);
    const t1 = clock();
    if (i >= spec.warmup) ms.push(t1 - t0);
  }
  performance.now = clock;
  counting = null;
  for (const k of Object.keys(calls)) calls[k] = Math.round(calls[k] / spec.frames);
  return {
    ms,
    calls,
    pixels: canvas.width * canvas.height,
    ratio,
    metres: riderD,
    sheet: sheetOf(inner),
    png: spec.shot ? real.toDataURL('image/png') : undefined,
  };
}

(globalThis as unknown as { sketchBench: typeof run }).sketchBench = run;

/** The scene's share of the canvas's pixels in the WebGL prototype (see `GlDetail`). */
export interface GlBenchSpec extends BenchSpec {
  sceneScale?: number;
  /** Ride first to the next village, city or bridge (gl-places), `lead` metres before it. */
  goto?: 'town' | 'city' | 'bridge' | 'grove' | 'flock';
  lead?: number;
  /** Load as a ride would (`prepare`: loading screen, browser cache) instead of `load`. */
  prepare?: boolean;
  /** The picture's style (gl-renderer `GlDetail.style`). */
  style?: 'sketch' | 'anime';
  /** Keep every third of the last 3 × `film` frames (PNG data URLs), to see things move. */
  film?: number;
}

/** The stage worker's code, put on the page by run.mjs; none: stages are built on the page. */
function stageWorker(): (() => Worker) | undefined {
  const src = (globalThis as { __glStageWorker?: string }).__glStageWorker;
  if (!src) return undefined;
  return () => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
}

/**
 * The same ride as `run`, drawn by the WebGL2 prototype (gl/gl-renderer.ts). `raster` waits
 * for the GPU after each frame (a one-pixel read), as `run` does for the canvas; `hollow`
 * times the JavaScript of a frame alone (the GL calls are only queued).
 */
export async function glRun(spec: GlBenchSpec): Promise<BenchResult> {
  const canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas);
  const renderer = new GlSketchRenderer(canvas, { worker: stageWorker() });
  const world = new SketchWorld();
  const tier = QUALITY[spec.quality];
  const ratio = pixelRatioFor(tier, spec.width, spec.height, spec.dpr);
  const day = daylightAt(spec.ambiance, (spec.minutes ?? 0) * 60);
  renderer.setLight(day.light, day.key);
  renderer.resize(spec.width, spec.height, ratio);
  renderer.setDetail({
    drawM: tier.drawM,
    rich: true,
    sceneScale: spec.sceneScale ?? 1,
    style: spec.style,
  });

  const route = new WorldRoute({ node: REGION_STARTS[spec.region] }, 7);
  const id = `bench-${spec.region}`;
  let riderD = 0;
  let version = -1;
  let course: Course | null = null;
  const stateAt = (at: number, i: number) =>
    world.setState({
      at,
      riderD,
      speed: spec.speed,
      grandmaLead: 6 + Math.sin(i / 90) * 4,
      leadRate: 0,
      ghostGap: 14,
      cadence: 88,
      effort: 1,
      intensity: 0,
      boosting: false,
      paused: false,
      speech: null,
      banner: null,
      events: [],
      surface: 1,
    });
  let prepared: PrepareReport | undefined;
  const film: string[] = [];
  if (spec.prepare) {
    // As a ride starts: the first course, then everything made behind the loading screen.
    route.update(0);
    course = load(buildCourse(id, route, 0, { start: 'START' }, null), spec.load ?? 1);
    version = route.version;
    world.setCourse(course);
    const screen = showLoading(document.body);
    const cache = await BakeCache.open();
    prepared = await renderer.prepare({
      ambiance: spec.ambiance,
      season: spec.season ?? 'summer',
      course,
      cache,
      onProgress: screen.progress,
      warm: () => {
        stateAt(1_000_000, 0);
        const view = world.view(1_000_000);
        return view ? ({ ...view, boil: 0 } as GlFrame) : null;
      },
    });
    screen.close();
  } else await renderer.load(spec.ambiance, spec.season ?? 'summer');
  const ms: number[] = [];
  const total = spec.warmup + spec.frames;
  const clock = performance.now.bind(performance);
  let at = 0;
  performance.now = () => at;
  let png: string | undefined;
  let arrived = !spec.goto;
  let tries = 0;
  let want: string | undefined;
  try {
    for (let i = 0; i < total; i++) {
      at = 1_000_000 + (i * 1000) / spec.fps;
      riderD += spec.speed / spec.fps;
      route.update(riderD);
      if (!course || route.version !== version || riderD - course.origin > SLIDE_M) {
        course = load(buildCourse(id, route, riderD, { start: 'START' }, course), spec.load ?? 1);
        version = route.version;
        world.setCourse(course);
      }
      if (!arrived) {
        // Ride ahead (without drawing) until the place asked for is in sight.
        // Only to a place on this stretch of road, so the renderer sees the same one.
        const places = findPlaces(course);
        want ??= townStyle(lookAt(course, riderD)) ?? '';
        const targets =
          spec.goto === 'flock'
            ? [...plantFlocks(course, places)].filter((_, k) => k % FLOCK_FLOATS === 0)
            : spec.goto === 'grove'
              ? placeWonders(course, places, () => true)
                  .filter((p) => (p.kind as string) === 'w-shrine')
                  .map((p) => p.d)
              : spec.goto === 'bridge'
                ? places.rivers.map((r) => r.d)
                : places.towns
                    .filter((t) => t.city === (spec.goto === 'city'))
                    // A town of the region's own style first, any after a while.
                    .filter((t) => tries > 60 || !want || t.style === want)
                    .map((t) => t.d);
        const lead = spec.lead ?? 140;
        const next = targets.find(
          (d) => d - lead > riderD + 20 && d - lead - course!.origin < SLIDE_M * 0.8,
        );
        if (next !== undefined) {
          riderD = next - lead;
          arrived = true;
          const t = places.towns.find((x) => x.d === next);
          console.log(`goto ${spec.goto} at ${Math.round(next)}${t ? ` ${t.style}` : ''}`);
        } else riderD += 700;
        if (tries++ < 400) {
          i--;
          continue;
        }
        arrived = true;
      }
      stateAt(at, i);
      const view = world.view(at);
      if (!view) continue;
      // The page's turn between frames (the stage worker's answers arrive then).
      await new Promise((r) => setTimeout(r, 0));
      const t0 = clock();
      renderer.skipPaint =
        !!spec.shot && i !== total - 1 && !(spec.film && i >= total - spec.film * 3);
      renderer.draw({ ...view, boil: Math.floor((i / spec.fps) * 5) % 3 });
      if (spec.raster && !spec.hollow) renderer.sync();
      const t1 = clock();
      if (i >= spec.warmup) ms.push(t1 - t0);
      if (spec.shot && i === total - 1) png = canvas.toDataURL('image/png');
      if (spec.film && i >= total - spec.film * 3 && (total - 1 - i) % 3 === 0)
        film.push(canvas.toDataURL('image/png'));
    }
  } finally {
    performance.now = clock;
  }
  const waited: Record<string, number[]> = {};
  for (const w of renderer.work) (waited[w.what] ??= []).push(w.ms);
  return {
    prepare: prepared,
    film,
    waited,
    ms,
    calls: {},
    pixels: canvas.width * canvas.height,
    ratio,
    metres: riderD,
    sheet: { side: 0, drawings: 0, tidies: 0, levels: 0 },
    png,
  };
}

(globalThis as unknown as { sketchGlBench: typeof glRun }).sketchGlBench = glRun;

/**
 * Drawings on their own, side by side on paper, `px` tall: to look at a new or changed
 * SVG file without riding to where it stands. Returns a PNG data URL.
 */
function art(
  svgs: string[],
  px: number,
  kinds: string[] = [],
  ambiance: Ambiance = 'day',
  season: Season = 'summer',
): string {
  const arts = svgs.map(parseArt);
  const pad = 24;
  const k = px / 100;
  const widths = arts.map((a) => (a.box[2] - a.box[0]) * k);
  const tall = Math.max(...arts.map((a) => (a.box[3] - a.box[1]) * k));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widths.reduce((sum, w) => sum + w + pad, pad));
  canvas.height = Math.ceil(tall + pad * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let x = pad;
  arts.forEach((a, i) => {
    const [l, , , b] = a.box;
    ctx.save();
    ctx.transform(k, 0, 0, k, x - l * k, pad + tall - b * k);
    const recolor = bakeColour(kinds[i] as SpriteKind, LIGHTS[ambiance], season);
    paintArt(new Pen(ctx, i * 7919 + 17), a, Math.min(3, Math.max(0.8, px / 50)) / k, INK, recolor);
    ctx.restore();
    x += widths[i] + pad;
  });
  return canvas.toDataURL('image/png');
}

(globalThis as unknown as { sketchArt: typeof art }).sketchArt = art;

/**
 * The two riders in every pose, in the shadow of each light: to see the poses and the
 * shadows without riding to a climb. Returns a PNG data URL.
 */
function riders(px: number): string {
  const poses: RiderPose[] = ['seated', 'standing', 'tuck'];
  const lights: Ambiance[] = ['day', 'morning', 'golden', 'dusk', 'overcast'];
  const cell = px * 1.3;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(cell * (poses.length * 2 + 2));
  canvas.height = Math.ceil(cell * 1.15 * lights.length);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const k = px / 200;
  lights.forEach((light, row) => {
    const shadow = shadowFor(LIGHTS[light]);
    const cells: [boolean, RiderPose, number][] = [
      ...poses.map((p) => [false, p, 0.6] as [boolean, RiderPose, number]),
      ...poses.map((p) => [false, p, 2.2] as [boolean, RiderPose, number]),
      [true, 'seated', 0.6],
      [true, 'seated', 2.2],
    ];
    cells.forEach(([grandma, pose, crank], col) => {
      ctx.save();
      ctx.translate(cell * (col + 0.5), cell * 1.15 * (row + 0.9));
      ctx.scale(k, k);
      paintRider(ctx, k, grandma, crank, 0, 0, pose, shadow);
      ctx.restore();
    });
  });
  return canvas.toDataURL('image/png');
}

(globalThis as unknown as { sketchRiders: typeof riders }).sketchRiders = riders;

/** A block banner every 300 m of road, seen from 120 m off, the next target painted past it. */
function benchBanner(riderD: number): { ahead: number; label: string; paint: string } | null {
  const ahead = 300 - (riderD % 300);
  return ahead <= 120 ? { ahead, label: 'HARD EFFORT', paint: '110%' } : null;
}

(globalThis as unknown as { sketchClearCache: () => Promise<void> }).sketchClearCache = () =>
  BakeCache.clear();
