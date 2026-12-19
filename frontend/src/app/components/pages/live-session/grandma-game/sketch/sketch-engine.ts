/**
 * Runs the sketch view: takes what the ride reports, places the world and draws a frame on
 * every screen refresh. It only needs a canvas and messages, so the same engine runs in a
 * worker (sketch.worker.ts) or, where that is not possible, on the page (sketch-host.ts).
 * It also keeps the frame rate under its cap and makes the picture coarser on a machine
 * that cannot keep up.
 */
import type { Ambiance } from '../maps/ambiance';
import { ClockLink } from './clock-link';
import { FramePacer } from './frame-pacer';
import { Course, EMPTY_COURSE } from './sketch-course';
import { Surface } from './sketch-ink';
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
import { SketchRenderer } from './sketch-renderer';
import { BOIL_VARIANTS } from './sketch-sprites';
import { RideState, SketchWorld } from './sketch-world';

/** A font file to load where the page's fonts do not reach (a worker). */
export interface FontSource {
  family: string;
  /** CSS `src` value, absolute URL. */
  src: string;
  descriptors: FontFaceDescriptors;
}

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
  /** True when the picture is drawn on its own thread. */
  worker: boolean;
}

export type SketchMessage =
  | {
      type: 'init';
      canvas: Surface;
      width: number;
      height: number;
      /** The screen's device pixels per CSS pixel. */
      dpr: number;
      reducedMotion: boolean;
      fonts: FontSource[];
      settings: SketchSettings;
    }
  | { type: 'resize'; width: number; height: number; dpr: number }
  /**
   * How far down the cards over the picture reach at its top, CSS px: `top` where grandma
   * speaks, `sky` where they span the whole width (a phone), 0 where the sky is open.
   */
  | { type: 'cover'; top: number; sky: number }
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
  /** The first frame of a course is on screen. */
  | { type: 'drawn'; courseId: string }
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
/** The first frame waits this long at most for the lettering font, ms. */
const FONT_WAIT_MS = 1200;
/** Back on screen, the first frame waits this long at most for the ride's report, ms. */
const OWED_WAIT_MS = 250;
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
  fonts?: FontFaceSet;
  createImageBitmap?: (source: Surface) => Promise<ImageBitmap>;
};

export class SketchEngine {
  private renderer?: SketchRenderer;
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
  /** Until then no frame is drawn: the lettering font is on its way (0: nothing awaited). */
  private fontsBy = 0;
  /** Frames cannot come sooner than this on this screen, ms (0: not known to be capped). */
  private paceMs = 0;
  /** The readout's current second (see `measure`). */
  private perf = { since: 0, frames: 0, worst: 0, draws: 0, draw: 0, worstDraw: 0 };
  private readonly scope = globalThis as unknown as FrameScope;
  /** The light last handed to the renderer, by name (see `daylightAt`). */
  private lightKey = '';

  constructor(private readonly reply: (msg: SketchReply, transfer?: Transferable[]) => void) {}

  handle(msg: SketchMessage): void {
    switch (msg.type) {
      case 'init':
        this.reducedMotion = msg.reducedMotion;
        this.world.calm = msg.reducedMotion;
        this.renderer = new SketchRenderer(msg.canvas);
        // After a reset of the graphics memory the canvas and every baked drawing are blank.
        (msg.canvas as Partial<EventTarget>).addEventListener?.('contextrestored', () =>
          this.renderer?.restore(),
        );
        this.size = { width: msg.width, height: msg.height, dpr: msg.dpr };
        this.paceMs = msg.settings.paceMs ?? 0;
        this.ceiling = msg.settings.maxQuality ?? msg.settings.quality;
        this.apply(msg.settings);
        this.loadFonts(msg.fonts);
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
      case 'cover':
        this.renderer?.setCover(msg.top, msg.sky);
        break;
      case 'course':
        if (msg.course.id !== this.course.id) this.watch.reset();
        this.course = msg.course;
        this.world.setCourse(msg.course);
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
        this.capture(msg.id);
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
    this.renderer?.setSeason(settings.season ?? 'summer');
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
    renderer.resize(size.width, size.height, ratio);
    // A machine that had to shrink the picture also gets a shorter road: half the strips.
    const drawM = this.shrink < 1 ? Math.min(tier.drawM, STRUGGLING_DRAW_M) : tier.drawM;
    // Nor the full landscape: it is the first thing a struggling machine gives up.
    renderer.setDetail({ drawM, extras: tier.extras, rich: tier.rich && this.shrink >= 1 });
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

  private stop(): void {
    this.running = false;
    this.scope.cancelAnimationFrame?.(this.frame);
    clearTimeout(this.timer);
  }

  /** `owed`: drawn out of turn, on the ride's first report since the view came back. */
  private tick(now: number, owed = false): void {
    const { renderer, settings } = this;
    if (!renderer || !settings || !settings.visible) return;
    if (now < this.fontsBy) return;
    if (owed ? !this.owed : this.owed && now - this.owedAt < OWED_WAIT_MS) return;
    if (!this.owed && !this.pacer.due(now, settings.maxFps)) return;
    this.owed = false;
    const view = this.world.view(performance.timeOrigin + now);
    if (!view) return;
    if (this.unfitted) this.fit();
    // The hour moves on with the ride, a small step now and then, taken softly.
    const day = daylightAt(settings.ambiance, view.time);
    if (day.key !== this.lightKey) {
      this.lightKey = day.key;
      renderer.setLight(day.light, day.key, true);
    }
    const boil = this.reducedMotion ? 0 : Math.floor((now / 1000) * BOIL_FPS) % BOIL_VARIANTS;
    const began = performance.now();
    renderer.draw({
      ...view,
      boil,
      worldBoil: view.paused ? boil : 0,
      outfits: settings.outfits,
      calm: this.reducedMotion,
    });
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
          worker: typeof document === 'undefined',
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

  /** The picture on screen, for the photo mode. */
  private capture(id: number): void {
    const canvas = this.renderer?.canvas;
    const make = this.scope.createImageBitmap;
    if (!canvas || !make) return this.reply({ type: 'capture', id, bitmap: null });
    make(canvas).then(
      (bitmap) => this.reply({ type: 'capture', id, bitmap }, [bitmap]),
      () => this.reply({ type: 'capture', id, bitmap: null }),
    );
  }

  /**
   * In a worker the page's fonts are not there: load the lettering font. The first frame
   * waits for it a moment, so nothing is baked with the wrong letters and baked again (a
   * second warm-up, a stall right after the loading screen). A font that takes longer is
   * not waited for: the drawings are baked again when it comes.
   */
  private loadFonts(sources: FontSource[]): void {
    const fonts = this.scope.fonts;
    if (!sources.length || !fonts || typeof FontFace === 'undefined') return;
    const loads = sources.map((s) => {
      const face = new FontFace(s.family, s.src, s.descriptors);
      fonts.add(face);
      return face.load();
    });
    this.fontsBy = performance.now() + FONT_WAIT_MS;
    Promise.allSettled(loads).then(() => {
      if (this.drawnCourse) this.renderer?.rebake();
      this.fontsBy = 0;
    });
  }
}
