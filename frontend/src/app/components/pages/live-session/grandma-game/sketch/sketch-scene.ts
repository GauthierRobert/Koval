/**
 * The game's picture, as the game component sees it: put a canvas on the stage, hand it a
 * road, report the ride, change a setting, take a photo. Behind it the engine prepares the
 * ride and draws with WebGPU. It also keeps the bookkeeping the component should not carry:
 * the loading state until the first frame, the quality tier in use, resizing.
 */
import type { OutfitId } from '../engine/outfits';
import type { Ambiance } from '../maps/ambiance';
import type { Season } from './sketch-seasons';
import { Course } from './sketch-course';
import {
  FrameClock,
  PREPARE_BUDGET_MS,
  PerfReport,
  SketchReply,
  SketchSettings,
} from './sketch-engine';
import { SketchHost, startSketch } from './sketch-host';
import {
  PHONE_FLOOR_FPS,
  QualityLevel,
  QualityPreference,
  detectQuality,
  isMobile,
  lowestOf,
} from './sketch-quality';
import { OUTFIT } from './sketch-riders';
import { RideState } from './sketch-world';
import type { RidePicture } from '../ride3d/ride-picture';

/**
 * The first frame should be there long before this (the preparation keeps to its budget):
 * after it the ride starts anyway.
 */
const FIRST_FRAME_MS = PREPARE_BUDGET_MS + 6000;
/** Photos are taken at this many pixels across at most. */
const PHOTO_MAX_W = 2560;

export interface SceneOptions {
  quality: QualityPreference;
  /** Tier the automatic quality settled on in an earlier ride. */
  autoCeiling?: QualityLevel;
  /** Pace the screen handed frames out at then, ms, when that was what held them back. */
  autoPace?: number;
  ambiance: Ambiance;
  /** The season's colours: see `sketch-seasons`. */
  season?: Season;
  maxFps: number;
  outfits: readonly OutfitId[];
  /** Show how the picture is drawn (frames a second, time per frame): see `SketchScene.perf`. */
  perf?: boolean;
}

export class SketchScene implements RidePicture {
  /** False when the browser cannot draw at all: the game falls back to its map. */
  shown = true;
  activeQuality: QualityLevel | null = null;
  /** How far the ride's preparation has got (0..1), null once the first frame is on screen. */
  loading: number | null = null;
  readonly step = 'world';
  /** How the picture was drawn over the last second, when the readout was asked for. */
  perf: PerfReport | null = null;
  private host?: SketchHost;
  private canvas?: HTMLCanvasElement;
  private settings?: SketchSettings;
  private resizeObserver?: ResizeObserver;
  private unwatchMotion?: () => void;
  private firstFrame?: ReturnType<typeof setTimeout>;
  private captures = new Map<number, (bitmap: ImageBitmap | null) => void>();
  private nextCapture = 1;
  private disposed = false;

  /**
   * `onChange` is called whenever `shown`, `loading` or `activeQuality` change; `onLower`
   * when slow frames made the engine step down to a lower tier.
   */
  constructor(
    private readonly onChange: () => void,
    private readonly onLower: (level: QualityLevel, paceMs?: number) => void = () => undefined,
  ) {}

  /** Starts drawing `course` on `stage`. Whatever was drawn before is dropped. */
  start(stage: HTMLElement, course: Course, options: SceneOptions): void {
    this.teardown();
    if (this.disposed || !this.shown) return;
    const quality =
      options.quality === 'auto' ? lowestOf(detectQuality(), options.autoCeiling) : options.quality;
    this.settings = {
      ambiance: options.ambiance,
      season: options.season,
      maxFps: options.maxFps,
      quality,
      autoQuality: options.quality === 'auto',
      // A tier remembered from a ride when the machine was busy is where this one starts,
      // not the best it will ever get: the engine may climb back to what the machine is.
      maxQuality: options.quality === 'auto' ? detectQuality() : undefined,
      outfits: outfitBits(options.outfits),
      visible: true,
      paceMs: options.quality === 'auto' ? options.autoPace : undefined,
      floorFps: isMobile() ? PHONE_FLOOR_FPS : 0,
      perf: options.perf,
    };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    canvas.className = 'sketch-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.replaceChildren(canvas);
    this.canvas = canvas;
    this.loading = 0;
    try {
      this.host = startSketch(
        canvas,
        {
          width: stage.clientWidth,
          height: stage.clientHeight,
          dpr: window.devicePixelRatio || 1,
          reducedMotion: motion.matches,
          settings: this.settings,
        },
        (reply) => this.onReply(reply),
      );
    } catch {
      return this.fail();
    }
    this.host.send({ type: 'course', course });
    this.activeQuality = quality;
    this.resizeObserver = new ResizeObserver(() =>
      this.host?.send({
        type: 'resize',
        width: stage.clientWidth,
        height: stage.clientHeight,
        dpr: window.devicePixelRatio || 1,
      }),
    );
    this.resizeObserver.observe(stage);
    // The setting can change during a ride (a system shortcut, a phone saving its battery).
    const onMotion = () => this.host?.send({ type: 'motion', reduced: motion.matches });
    motion.addEventListener?.('change', onMotion);
    this.unwatchMotion = () => motion.removeEventListener?.('change', onMotion);
    this.firstFrame = setTimeout(() => this.loaded(), FIRST_FRAME_MS);
    this.onChange();
  }

  /** A further stretch of the same ride's road (the road ahead was chosen, or moved on). */
  setCourse(course: Course): void {
    this.host?.send({ type: 'course', course });
  }

  /** The ride as it is now. Stamped here: the engine carries the riders on from this instant. */
  report(state: Omit<RideState, 'at'>): void {
    this.host?.send({ type: 'state', state: { ...state, at: FrameClock.now() } });
  }

  update(change: Partial<Omit<SketchSettings, 'outfits' | 'quality' | 'autoQuality'>>): void {
    if (!this.settings) return;
    const next = { ...this.settings, ...change };
    const same = (Object.keys(next) as (keyof SketchSettings)[]).every(
      (key) => next[key] === this.settings?.[key],
    );
    if (same) return;
    this.settings = next;
    this.host?.send({ type: 'settings', settings: next });
  }

  setOutfits(outfits: readonly OutfitId[]): void {
    if (!this.settings) return;
    this.settings = { ...this.settings, outfits: outfitBits(outfits) };
    this.host?.send({ type: 'settings', settings: this.settings });
  }

  /** The picture on screen as a canvas of its own, for the photo mode. */
  async capture(): Promise<HTMLCanvasElement | null> {
    const host = this.host;
    if (!host || this.loading !== null) return null;
    const id = this.nextCapture++;
    const bitmap = await new Promise<ImageBitmap | null>((resolve) => {
      this.captures.set(id, resolve);
      host.send({ type: 'capture', id });
      setTimeout(() => resolve(null), 2000);
    });
    this.captures.delete(id);
    if (!bitmap) return null;
    const scale = Math.min(1, PHOTO_MAX_W / bitmap.width);
    const out = document.createElement('canvas');
    out.width = Math.round(bitmap.width * scale);
    out.height = Math.round(bitmap.height * scale);
    out.getContext('2d')?.drawImage(bitmap, 0, 0, out.width, out.height);
    bitmap.close();
    return out;
  }

  /** The browser might draw after all (a second try from the map view). */
  retry(): void {
    this.shown = true;
  }

  teardown(): void {
    clearTimeout(this.firstFrame);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.unwatchMotion?.();
    this.unwatchMotion = undefined;
    this.host?.dispose();
    this.host = undefined;
    this.canvas?.parentElement?.replaceChildren();
    this.canvas = undefined;
    this.captures.forEach((resolve) => resolve(null));
    this.captures.clear();
    this.loading = null;
    this.perf = null;
  }

  dispose(): void {
    this.disposed = true;
    this.teardown();
  }

  private onReply(reply: SketchReply): void {
    if (reply.type === 'drawn') this.loaded();
    else if (reply.type === 'progress') {
      if (this.loading === null) return;
      this.loading = reply.done;
      this.onChange();
    } else if (reply.type === 'failed') {
      this.teardown();
      this.fail();
    } else if (reply.type === 'capture') this.captures.get(reply.id)?.(reply.bitmap);
    else if (reply.type === 'perf') {
      this.perf = reply.report;
      this.onChange();
    } else {
      this.activeQuality = reply.level;
      if (this.settings) this.settings = { ...this.settings, quality: reply.level };
      this.onLower(reply.level, reply.paceMs);
      this.onChange();
    }
  }

  /** The browser cannot draw the picture: the game shows its map instead. */
  private fail(): void {
    this.shown = false;
    this.loading = null;
    this.onChange();
  }

  private loaded(): void {
    clearTimeout(this.firstFrame);
    if (this.loading === null) return;
    this.loading = null;
    this.onChange();
  }
}

function outfitBits(outfits: readonly OutfitId[]): number {
  return outfits.reduce((bits, id) => bits | OUTFIT[id], 0);
}
