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
import { LIGHTS } from './sketch-looks';
import {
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
  ambiance: Ambiance;
  /** Frames per second at most. */
  maxFps: number;
  quality: QualityLevel;
  /** True: the engine may lower `quality` by itself when frames are slow. */
  autoQuality: boolean;
  /** Grandma's outfits (see `OUTFIT`). */
  outfits: number;
  /** False while another view covers the game: nothing is drawn. */
  visible: boolean;
  /** Pace this screen handed frames out at on an earlier ride, ms (see `SketchEngine.paced`). */
  paceMs?: number;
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
   * Frames were slow: the engine changed to this tier. `paceMs`: coarser pictures were no
   * faster, the screen hands frames out at that pace and the picture is judged against it.
   */
  | { type: 'quality'; level: QualityLevel; paceMs?: number }
  | { type: 'capture'; id: number; bitmap: ImageBitmap | null };

/** How far the road is drawn once the picture had to shrink, metres. */
const STRUGGLING_DRAW_M = 500;
/** The first frame waits this long at most for the lettering font, ms. */
const FONT_WAIT_MS = 1200;
/** The stage's size has to hold this long before the picture is fitted to it, ms. */
const RESIZE_SETTLE_MS = 120;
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
  /** When the picture stopped fitting its stage or its tier, ms (NaN: it fits). */
  private resized = Number.NEGATIVE_INFINITY;
  private readonly probe = new PaceProbe();
  private readonly link = new ClockLink();
  /** Until then no frame is drawn: the lettering font is on its way (0: nothing awaited). */
  private fontsBy = 0;
  /** Frames cannot come sooner than this on this screen, ms (0: not known to be capped). */
  private paceMs = 0;
  private readonly scope = globalThis as unknown as FrameScope;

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
        this.apply(msg.settings);
        this.loadFonts(msg.fonts);
        this.start();
        break;
      case 'resize':
        // Fitted when the next frame is drawn, once the stage has stopped changing: a window
        // being dragged sends a size per frame, and each fit paints the backdrop again.
        this.size = { width: msg.width, height: msg.height, dpr: msg.dpr };
        this.resized = performance.now();
        break;
      case 'course':
        if (msg.course.id !== this.course.id) this.watch.reset();
        this.course = msg.course;
        this.world.setCourse(msg.course);
        break;
      case 'state':
        this.world.setState({ ...msg.state, at: this.link.local(msg.state.at, FrameClock.now()) });
        break;
      case 'settings':
        // A tier picked by hand: what was learnt on the way down no longer applies.
        if (msg.settings.quality !== this.settings?.quality) this.probe.reset();
        this.apply(msg.settings);
        break;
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
    if (settings.ambiance !== before?.ambiance) this.renderer?.setLight(LIGHTS[settings.ambiance]);
    if (settings.quality !== before?.quality) {
      // A tier picked by hand starts at its full size again.
      if (before && !settings.autoQuality) this.shrink = 1;
      this.refit();
    }
  }

  /** The picture's size changes with the next frame (never between two: see `fit`). */
  private refit(): void {
    this.resized = Number.NEGATIVE_INFINITY;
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
    renderer.setDetail({ drawM, extras: tier.extras });
    this.resized = Number.NaN;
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

  private tick(now: number): void {
    const { renderer, settings } = this;
    if (!renderer || !settings || !settings.visible) return;
    if (now < this.fontsBy) return;
    if (!this.pacer.due(now, settings.maxFps)) return;
    const view = this.world.view(performance.timeOrigin + now);
    if (!view) return;
    if (now - this.resized >= RESIZE_SETTLE_MS) this.fit();
    const boil = this.reducedMotion ? 0 : Math.floor((now / 1000) * BOIL_FPS) % BOIL_VARIANTS;
    renderer.draw({
      ...view,
      boil,
      worldBoil: view.paused ? boil : 0,
      outfits: settings.outfits,
      calm: this.reducedMotion,
    });
    if (this.drawnCourse !== this.course.id) {
      this.drawnCourse = this.course.id;
      this.reply({ type: 'drawn', courseId: this.course.id });
    }
    // A stopped ride is drawn slowly on purpose: its frames say nothing about the machine.
    // A pace remembered from another day only holds while the screen still refreshes that
    // slowly: a phone no longer saving its battery is judged at full speed again.
    const pace = this.pacer.refresh >= this.paceMs * PACE_HOLDS ? this.paceMs : 0;
    if (
      settings.autoQuality &&
      !view.paused &&
      this.watch.sample(now - this.lastDrawn, settings.maxFps, pace)
    )
      this.slow(this.watch.mean);
    this.lastDrawn = now;
  }

  /** Frames come too late: a coarser picture, unless the screen is what sets their pace. */
  private slow(mean: number): void {
    const settings = this.settings;
    if (!settings) return;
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
