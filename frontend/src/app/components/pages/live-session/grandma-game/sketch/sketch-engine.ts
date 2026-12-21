/**
 * Runs the game's picture: takes what the ride reports, places the world and draws a frame
 * on every screen refresh with the WebGL renderer (gl/). Before the first frame the renderer
 * prepares the ride behind the loading screen (drawings, road, horizons), so nothing is
 * baked during the ride. It also keeps the frame rate under its cap and makes the picture
 * coarser on a machine that cannot keep up.
 */
import { BakeCache } from '../gl/gl-cache';
import { GlFrame, GlSketchRenderer, GlStyle } from '../gl/gl-renderer';
import type { Ambiance } from '../maps/ambiance';
import { ClockLink } from './clock-link';
import { FramePacer } from './frame-pacer';
import { Course, EMPTY_COURSE } from './sketch-course';
import { daylightAt } from './sketch-daylight';
import type { Season } from './sketch-seasons';
import {
  ClimbBack,
  FrameWatch,
  MIN_SHRINK,
  PaceProbe,
  PictureSize,
  QUALITY,
  SHRINK_STEP,
  QualityLevel,
  lowerQuality,
  pixelRatioFor,
} from './sketch-quality';
import { BOIL_VARIANTS } from './sketch-sprites';
import { RideState, SketchWorld } from './sketch-world';

/**
 * The picture's look: the painted anime look; `?style=solarpunk` in the address shows the
 * solarpunk proof of concept instead (bold ink, sunlit greens, solar panels and vines).
 */
const LOOK: GlStyle =
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('style') === 'solarpunk'
    ? 'solarpunk'
    : 'anime';

export interface SketchSettings {
  /** The light the ride starts under: it moves on as the ride goes (see `daylightAt`). */
  ambiance: Ambiance;
  /** The season's colours (see `sketch-seasons`); summer when not given. */
  season?: Season;
  /** Frames per second at most. */
  maxFps: number;
  quality: QualityLevel;
  /**
   * True: the engine may lower `quality` by itself when frames are slow, and raise it again,
   * up to `maxQuality`, once they have come on time for a while.
   */
  autoQuality: boolean;
  /** The finest tier this machine is given on `auto` (default: the one it starts on). */
  maxQuality?: QualityLevel;
  /** Grandma's outfits (see `OUTFIT`). */
  outfits: number;
  /** False while another view covers the game: nothing is drawn. */
  visible: boolean;
  /** Pace this screen handed frames out at on an earlier ride, ms (see `SketchEngine.paced`). */
  paceMs?: number;
  /** Frames are only judged slow as they fall toward this many a second (a phone); 0: at once. */
  floorFps?: number;
  /** True: the engine reports its frame times once a second (see `PerfReport`). */
  perf?: boolean;
}

/**
 * How the picture has been drawn over the last second, for the readout (`?perf=1`). Frames
 * are counted as the screen got them; `drawMs` is only the time this thread spent on one:
 * what the graphics card then takes shows in the frames' times, not here.
 */
export interface PerfReport {
  /** Frames drawn in the second. */
  fps: number;
  /** Time from one frame to the next, ms: the mean and the longest. */
  frameMs: number;
  worstMs: number;
  /** Time spent drawing a frame on the engine's thread, ms: the mean and the longest. */
  drawMs: number;
  worstDrawMs: number;
  quality: QualityLevel;
  /** The canvas, device px, and the share of the tier's pixels drawn a side. */
  width: number;
  height: number;
  shrink: number;
}

export type SketchMessage =
  | {
      type: 'init';
      canvas: HTMLCanvasElement;
      width: number;
      height: number;
      /** The screen's device pixels per CSS pixel. */
      dpr: number;
      reducedMotion: boolean;
      settings: SketchSettings;
    }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'course'; course: Course }
  /** `state.at` is on the page's frame clock (see `FrameClock`); the engine puts it on its own. */
  | { type: 'state'; state: RideState }
  | { type: 'settings'; settings: SketchSettings }
  /** The rider's "reduce motion" setting changed during the ride. */
  | { type: 'motion'; reduced: boolean }
  | { type: 'capture'; id: number }
  | { type: 'dispose' };

/** What the engine tells the page. */
export type SketchReply =
  /** How far the ride's preparation has got, 0..1 (the loading screen's bar). */
  | { type: 'progress'; done: number }
  /** The first frame of a course is on screen. */
  | { type: 'drawn'; courseId: string }
  /** The picture cannot be drawn (the preparation failed, the graphics card was lost). */
  | { type: 'failed' }
  /**
   * The engine changed to this tier: a lower one because frames were slow, or a higher one
   * again once they had come on time for a while. `paceMs`: coarser pictures were no faster,
   * the screen hands frames out at that pace and the picture is judged against it.
   */
  | { type: 'quality'; level: QualityLevel; paceMs?: number }
  | { type: 'perf'; report: PerfReport }
  | { type: 'capture'; id: number; bitmap: ImageBitmap | null };

/** How far the road is drawn once the picture had to shrink, metres. */
const STRUGGLING_DRAW_M = 500;
/** The preparation before the ride takes about this long at most, ms (see `prepare`). */
export const PREPARE_BUDGET_MS = 9000;
/** Back on screen, the first frame waits this long at most for the ride's report, ms. */
const OWED_WAIT_MS = 250;
/**
 * Frames further apart than this (ms) mean the machine cannot keep up, even at the lowest
 * tier: the page then rests between frames for `REST_SHARE` of the gap, counted from the
 * next refresh (the canvas is committed on the page's main thread after the draw, which is
 * what takes the time). That thread also records the ride and reads the sensors.
 */
const STARVED_MS = 60;
const REST_SHARE = 0.5;
/** The readout is sent this often, ms. */
const PERF_EVERY_MS = 1000;
/** Re-tracings per second of what stays put on screen. */
const BOIL_FPS = 5;
/** A remembered pace holds while the screen's refreshes are no shorter than this share of it. */
const PACE_HOLDS = 0.9;
/** `Date.now()` and the frame clock drift apart by more than this after a clock change. */
const CLOCK_DRIFT_MS = 100;

/**
 * The time frames are drawn on: `performance.timeOrigin + performance.now()`, in milliseconds
 * with fractions. Unlike `Date.now()` it is the timestamp `requestAnimationFrame` hands out,
 * and the page and its workers read the same value from it.
 */
export class FrameClock {
  private offset = FrameClock.now() - Date.now();

  static now(): number {
    return performance.timeOrigin + performance.now();
  }

  /** A `Date.now()` instant on the frame clock. */
  fromWall(wallMs: number): number {
    // Measured once: measuring on every call would jitter by a millisecond, a visible step.
    const offset = FrameClock.now() - Date.now();
    if (Math.abs(offset - this.offset) > CLOCK_DRIFT_MS) this.offset = offset;
    return wallMs + this.offset;
  }
}

type FrameScope = {
  requestAnimationFrame?: (cb: (now: number) => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  createImageBitmap?: (source: HTMLCanvasElement) => Promise<ImageBitmap>;
};

/** The worker the renderer builds the road's geometry in. */
function stageWorker(): Worker {
  return new Worker(new URL('../gl/gl-stage-worker', import.meta.url), { type: 'module' });
}

export class SketchEngine {
  private renderer?: GlSketchRenderer;
  /** The ride is being prepared (no frame is drawn); then it is ready. */
  private preparing = false;
  private ready = false;
  /** Photos asked for: taken right after the next frame (the canvas is cleared after it). */
  private captures: number[] = [];
  private readonly world = new SketchWorld();
  private readonly pacer = new FramePacer();
  private readonly watch = new FrameWatch();
  private course: Course = EMPTY_COURSE;
  private settings?: SketchSettings;
  private size = { width: 0, height: 0, dpr: 1 };
  private reducedMotion = false;
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private lastDrawn = Number.NaN;
  /** No frame before this time (rAF clock, ms): see `STARVED_MS`. */
  private restUntil = 0;
  /** A rest owed by the last frame, ms, started on the next refresh. */
  private rest = 0;
  private drawnCourse = '';
  /** Share of the tier's pixels drawn (a side): below 1 once the lowest tier was too much. */
  private shrink = 1;
  /** The picture no longer fits its stage or its tier: it is fitted with the next frame. */
  private unfitted = true;
  private readonly probe = new PaceProbe();
  private readonly climb = new ClimbBack();
  /** The finest tier the automatic quality may go back up to. */
  private ceiling: QualityLevel = 'low';
  /** A frame is owed as soon as the ride reports: the view has just come back on screen. */
  private owed = false;
  private owedAt = 0;
  private readonly link = new ClockLink();
  /** Frames cannot come sooner than this on this screen, ms (0: not known to be capped). */
  private paceMs = 0;
  /** The readout's current second (see `measure`). */
  private perf = { since: 0, frames: 0, worst: 0, draws: 0, draw: 0, worstDraw: 0 };
  private readonly scope = globalThis as unknown as FrameScope;
  /** The light last handed to the renderer, by name (see `daylightAt`). */
  private lightKey = '';

  constructor(private readonly reply: (msg: SketchReply) => void) {}

  handle(msg: SketchMessage): void {
    switch (msg.type) {
      case 'init':
        this.reducedMotion = msg.reducedMotion;
        this.world.calm = msg.reducedMotion;
        this.renderer = new GlSketchRenderer(msg.canvas, { worker: stageWorker });
        // After a reset of the graphics memory every texture is gone: the game shows its map.
        msg.canvas.addEventListener('webglcontextlost', () => this.fail());
        this.size = { width: msg.width, height: msg.height, dpr: msg.dpr };
        this.paceMs = msg.settings.paceMs ?? 0;
        this.ceiling = msg.settings.maxQuality ?? msg.settings.quality;
        this.apply(msg.settings);
        this.start();
        break;
      case 'resize':
        // Fitted when the next frame is drawn: a canvas left at its old size is stretched to
        // the new stage by the page, riders squashed flat for a third of a second after a
        // phone is turned. Only the canvas follows at once; the renderer makes its drawings
        // again for the new size when the stage has stopped changing (a dragged window
        // sends a size per frame).
        this.size = { width: msg.width, height: msg.height, dpr: msg.dpr };
        this.unfitted = true;
        break;
      case 'course':
        if (msg.course.id !== this.course.id) this.watch.reset();
        this.course = msg.course;
        this.world.setCourse(msg.course);
        if (!this.preparing && !this.ready && msg.course.length) void this.prepare();
        break;
      case 'state':
        this.world.setState({ ...msg.state, at: this.link.local(msg.state.at, FrameClock.now()) });
        // Back on screen: this is the first news of the ride since. Drawn now, not at the
        // next refresh: until then the stage shows the picture it had when it was hidden.
        if (this.owed) this.tick(performance.now(), true);
        break;
      case 'settings': {
        // A tier picked by hand: what was learnt on the way down no longer applies.
        if (msg.settings.quality !== this.settings?.quality) {
          this.probe.reset();
          this.climb.reset();
          this.ceiling = msg.settings.maxQuality ?? msg.settings.quality;
        }
        // Hidden behind another view, the ride went on: its last report is old news, and so
        // is the picture on the canvas. The next frame waits for a fresh report.
        this.owed = msg.settings.visible && this.settings?.visible === false;
        this.owedAt = performance.now();
        this.apply(msg.settings);
        break;
      }
      case 'motion':
        this.reducedMotion = this.world.calm = msg.reduced;
        break;
      case 'capture':
        if (this.ready) this.captures.push(msg.id);
        else this.reply({ type: 'capture', id: msg.id, bitmap: null });
        break;
      case 'dispose':
        this.stop();
        break;
    }
  }

  private apply(settings: SketchSettings): void {
    const before = this.settings;
    this.settings = settings;
    if (settings.ambiance !== before?.ambiance) {
      // Another light picked: at once, where the ride has got to under it.
      const day = daylightAt(settings.ambiance, this.world.rideTime);
      this.lightKey = day.key;
      this.renderer?.setLight(day.light, day.key);
    }
    if (settings.quality !== before?.quality) {
      // A tier picked by hand starts at its full size again.
      if (before && !settings.autoQuality) this.shrink = 1;
      this.refit();
    }
  }

  /** The picture's size changes with the next frame (never between two: see `fit`). */
  private refit(): void {
    this.unfitted = true;
    this.watch.reset();
  }

  /**
   * Sizes the canvas for the stage and the quality tier. Sizing a canvas clears it, so this
   * only runs right before a frame is drawn.
   */
  private fit(): void {
    const { renderer, settings, size } = this;
    if (!renderer || !settings) return;
    const tier = QUALITY[settings.quality];
    const ratio = pixelRatioFor(tier, size.width, size.height, size.dpr) * this.shrink;
    // A machine that had to shrink the picture also gets a shorter road.
    const drawM = this.shrink < 1 ? Math.min(tier.drawM, STRUGGLING_DRAW_M) : tier.drawM;
    // Nor the full landscape: it is the first thing a struggling machine gives up.
    const rich = tier.rich && this.shrink >= 1;
    renderer.setDetail({ drawM, rich, sceneScale: 1, style: LOOK });
    renderer.resize(size.width, size.height, ratio);
    this.unfitted = false;
    this.watch.reset();
  }

  private start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.tick(now);
      this.schedule(loop);
    };
    this.schedule(loop);
  }

  private schedule(loop: (now: number) => void): void {
    if (this.scope.requestAnimationFrame) this.frame = this.scope.requestAnimationFrame(loop);
    else this.timer = setTimeout(() => loop(performance.now()), 16);
  }

  /**
   * Everything the ride needs before its first frame, behind the loading screen: the
   * drawings (from the browser's cache after the first ride), the road, the horizons.
   */
  private async prepare(): Promise<void> {
    const { renderer, settings } = this;
    if (!renderer || !settings) return;
    this.preparing = true;
    this.fit();
    try {
      await renderer.prepare({
        ambiance: settings.ambiance,
        season: settings.season,
        course: this.course,
        cache: await BakeCache.open(),
        budgetMs: PREPARE_BUDGET_MS,
        onProgress: (done) => this.running && this.reply({ type: 'progress', done }),
        warm: () => this.frameAt(FrameClock.now(), 0),
      });
    } catch {
      return this.fail();
    }
    this.preparing = false;
    this.ready = this.running;
  }

  /** The picture can no longer be drawn: the page shows the game's map instead. */
  private fail(): void {
    if (!this.running) return;
    this.stop();
    this.reply({ type: 'failed' });
  }

  private frameAt(at: number, boil: number): GlFrame | null {
    const view = this.world.view(at);
    return view && { ...view, boil };
  }

  private stop(): void {
    this.running = false;
    this.scope.cancelAnimationFrame?.(this.frame);
    clearTimeout(this.timer);
  }

  /** `owed`: drawn out of turn, on the ride's first report since the view came back. */
  private tick(now: number, owed = false): void {
    const { renderer, settings } = this;
    if (!renderer || !settings || !settings.visible || !this.ready) return;
    if (owed ? !this.owed : this.owed && now - this.owedAt < OWED_WAIT_MS) return;
    if (this.rest) {
      this.restUntil = now + this.rest;
      this.rest = 0;
    }
    if (!this.owed && (now < this.restUntil || !this.pacer.due(now, settings.maxFps))) return;
    this.owed = false;
    const boil = this.reducedMotion ? 0 : Math.floor((now / 1000) * BOIL_FPS) % BOIL_VARIANTS;
    const view = this.frameAt(performance.timeOrigin + now, boil);
    if (!view) return;
    if (this.unfitted) this.fit();
    // The hour moves on with the ride, a small step now and then.
    const day = daylightAt(settings.ambiance, view.time);
    if (day.key !== this.lightKey) {
      this.lightKey = day.key;
      renderer.setLight(day.light, day.key);
    }
    const began = performance.now();
    renderer.draw(view);
    if (this.captures.length) this.capture();
    if (settings.perf) this.measure(now, performance.now() - began);
    if (this.drawnCourse !== this.course.id) {
      this.drawnCourse = this.course.id;
      this.reply({ type: 'drawn', courseId: this.course.id });
    }
    // A stopped ride is drawn slowly on purpose: its frames say nothing about the machine.
    // A pace remembered from another day only holds while the screen still refreshes that
    // slowly: a phone no longer saving its battery is judged at full speed again.
    const pace = this.pacer.refresh >= this.paceMs * PACE_HOLDS ? this.paceMs : 0;
    if (settings.autoQuality && !view.paused) {
      if (this.watch.sample(now - this.lastDrawn, settings.maxFps, pace, settings.floorFps))
        this.slow(this.watch.mean);
      else this.fast(now);
    }
    const gap = now - this.lastDrawn;
    this.rest = gap > STARVED_MS && gap < 1000 ? gap * REST_SHARE : 0;
    this.lastDrawn = now;
  }

  /** Adds a frame to the readout's second, and reports when the second is over. */
  private measure(now: number, drawMs: number): void {
    const p = this.perf;
    const gap = now - this.lastDrawn;
    if (gap > 0 && gap < 1000) {
      p.frames++;
      p.worst = Math.max(p.worst, gap);
    }
    p.draws++;
    p.draw += drawMs;
    p.worstDraw = Math.max(p.worstDraw, drawMs);
    const span = now - p.since;
    if (span < PERF_EVERY_MS) return;
    const canvas = this.renderer?.canvas;
    if (p.frames && canvas && this.settings)
      this.reply({
        type: 'perf',
        report: {
          fps: (p.frames * 1000) / span,
          frameMs: span / p.frames,
          worstMs: p.worst,
          drawMs: p.draw / p.draws,
          worstDrawMs: p.worstDraw,
          quality: this.settings.quality,
          width: canvas.width,
          height: canvas.height,
          shrink: this.shrink,
        },
      });
    this.perf = { since: now, frames: 0, worst: 0, draws: 0, draw: 0, worstDraw: 0 };
  }

  /** Frames have come on time for a while: the finer picture again, a step at a time. */
  private fast(now: number): void {
    const settings = this.settings;
    if (!settings) return;
    const size = { quality: settings.quality, shrink: this.shrink };
    const finer = this.climb.next(this.watch.onTimeMs, size, this.ceiling);
    if (!finer) return;
    this.climb.tried(now);
    // What the steps down taught about the screen's pace was learnt on another picture.
    this.probe.reset();
    this.shrink = finer.shrink;
    if (finer.quality === settings.quality) return this.refit();
    this.apply({ ...settings, quality: finer.quality });
    this.reply({ type: 'quality', level: finer.quality, paceMs: this.paceMs || undefined });
  }

  /** Frames come too late: a coarser picture, unless the screen is what sets their pace. */
  private slow(mean: number): void {
    const settings = this.settings;
    if (!settings) return;
    this.climb.failed(performance.now());
    const back = this.probe.judge(mean, { quality: settings.quality, shrink: this.shrink });
    if (back) this.paced(mean, back);
    else this.stepDown(this.watch.farBehind);
  }

  /** Back to the picture `from` before the steps down, judged at the screen's pace from now on. */
  private paced(mean: number, from: PictureSize): void {
    const settings = this.settings;
    if (!settings) return;
    this.paceMs = mean;
    this.shrink = from.shrink;
    this.settings = { ...settings, quality: from.quality };
    this.refit();
    this.reply({ type: 'quality', level: from.quality, paceMs: mean });
  }

  /** `far`: the machine is far behind, so go down two steps at once (an old computer). */
  private stepDown(far: boolean): void {
    const settings = this.settings;
    if (!settings) return;
    const lower = lowerQuality(settings.quality);
    if (!lower) {
      // Already on the lowest tier: draw fewer pixels, the screen stretches them.
      if (this.shrink <= MIN_SHRINK) return;
      const step = far ? SHRINK_STEP * SHRINK_STEP : SHRINK_STEP;
      this.shrink = Math.max(MIN_SHRINK, this.shrink * step);
      return this.refit();
    }
    const level = far ? 'low' : lower;
    if (far) this.shrink = Math.max(MIN_SHRINK, this.shrink * SHRINK_STEP);
    this.apply({ ...settings, quality: level });
    this.reply({ type: 'quality', level, paceMs: this.paceMs || undefined });
  }

  /**
   * The picture on screen, for the photo mode: copied right after it was drawn, before the
   * browser shows it and clears the canvas.
   */
  private capture(): void {
    const canvas = this.renderer?.canvas;
    const make = this.scope.createImageBitmap;
    for (const id of this.captures.splice(0)) {
      if (!canvas || !make) {
        this.reply({ type: 'capture', id, bitmap: null });
        continue;
      }
      make(canvas).then(
        (bitmap) => this.reply({ type: 'capture', id, bitmap }),
        () => this.reply({ type: 'capture', id, bitmap: null }),
      );
    }
  }
}
