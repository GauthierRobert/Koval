/**
 * The ride drawn by Godot (the /godot project, built into public/ride3d by
 * scripts/ride3d/export.mjs). It lives in a frame of its own, so leaving the ride frees all of
 * it, and only draws: road, race, workout and numbers stay the game's. Messages both ways are
 * described in `ride3d-messages`.
 */
import { OUTFIT } from '../sketch/sketch-riders';
import { isWonder, WonderId } from '../engine/wonders';
import type { OutfitId } from '../engine/outfits';
import type { Course } from '../sketch/sketch-course';
import type { PerfReport } from '../sketch/sketch-engine';
import { detectQuality, QualityLevel } from '../sketch/sketch-quality';
import type { SceneOptions } from '../sketch/sketch-scene';
import type { RideState } from '../sketch/sketch-world';
import { courseMessage, RIDE3D_PIXELS, Ride3dReply } from './ride3d-messages';
import { loadedShare, LoadingStep } from './loading-steps';
import { Ride3dFiles, ride3dFiles } from './ride3d-files';
import type { RidePicture, SettingsChange } from './ride-picture';

const PAGE = 'ride3d/index.html';
/** Nothing heard from the frame for this long while it loads: it will not come. */
const SILENCE_MS = 45_000;
const CAPTURE_MS = 4000;

interface Ride3dSettings {
  ambiance: string;
  maxFps: number;
  visible: boolean;
  outfits: number;
  pixels: number;
  perf: boolean;
}

export class Ride3dScene implements RidePicture {
  shown = true;
  activeQuality: QualityLevel | null = null;
  loading: number | null = null;
  step: LoadingStep = 'files';
  perf: PerfReport | null = null;
  private frame?: HTMLIFrameElement;
  private settings?: Ride3dSettings;
  private awake = false;
  private waiting: object[] = [];
  private at = 0;
  /** Counts the starts: an older one's download must not open its frame. */
  private starts = 0;
  private silence?: ReturnType<typeof setTimeout>;
  private captures = new Map<number, (data: string | null) => void>();
  private nextCapture = 1;
  private readonly onMessage = (event: MessageEvent): void => this.hear(event);

  /** `onFail`: it cannot draw here (no engine, no graphics): another picture must take over. */
  constructor(
    private readonly onChange: () => void,
    private readonly onFail: (why: string) => void,
    private readonly onGust: (seconds: number) => void = () => undefined,
    private readonly onWonder: (wonder: WonderId) => void = () => undefined,
    private readonly files: Ride3dFiles = ride3dFiles(),
  ) {}

  start(stage: HTMLElement, course: Course, options: SceneOptions): void {
    this.teardown();
    this.activeQuality = options.quality === 'auto' ? detectQuality() : options.quality;
    this.settings = {
      ambiance: options.ambiance,
      maxFps: options.maxFps,
      visible: true,
      outfits: bits(options.outfits),
      pixels: RIDE3D_PIXELS[this.activeQuality],
      perf: !!options.perf,
    };
    this.loading = 0;
    this.step = 'files';
    this.send({ type: 'settings', settings: this.settings });
    this.setCourse(course);
    if (this.files.ready) this.open(stage);
    else {
      const start = ++this.starts;
      // Fetched or not, the frame opens: it gets by itself what is missing, or says why not.
      void this.files.load().then(() => {
        if (start === this.starts && this.settings) this.open(stage);
      });
    }
    this.onChange();
  }

  /** The frame, its engine and its world: from here on it talks. */
  private open(stage: HTMLElement): void {
    this.progress('engine', 0);
    window.addEventListener('message', this.onMessage);
    const frame = document.createElement('iframe');
    // The game's own controls lie over it: it takes no pointer, no focus.
    frame.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none';
    frame.title = '';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.src = new URL(PAGE, document.baseURI).href;
    stage.replaceChildren(frame);
    this.frame = frame;
    this.listenFor();
  }

  setCourse(course: Course): void {
    this.send({ type: 'course', course: courseMessage(course), at: this.at });
  }

  report(state: Omit<RideState, 'at'>): void {
    this.at = state.riderD;
    // A late engine needs the ride as it is, not as it was.
    if (this.awake) this.send({ type: 'state', state });
  }

  update(change: SettingsChange): void {
    if (!this.settings) return;
    const next: Ride3dSettings = {
      ...this.settings,
      ambiance: change.ambiance ?? this.settings.ambiance,
      maxFps: change.maxFps ?? this.settings.maxFps,
      visible: change.visible ?? this.settings.visible,
    };
    this.apply(next);
  }

  setOutfits(outfits: readonly OutfitId[]): void {
    if (this.settings) this.apply({ ...this.settings, outfits: bits(outfits) });
  }

  async capture(): Promise<HTMLCanvasElement | null> {
    if (!this.frame || this.loading !== null) return null;
    const id = this.nextCapture++;
    const data = await new Promise<string | null>((resolve) => {
      this.captures.set(id, resolve);
      this.send({ type: 'capture', id });
      setTimeout(() => resolve(null), CAPTURE_MS);
    });
    this.captures.delete(id);
    if (!data) return null;
    const image = new Image();
    image.src = `data:image/jpeg;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d')?.drawImage(image, 0, 0);
    return canvas;
  }

  retry(): void {
    this.shown = true;
  }

  teardown(): void {
    this.starts++;
    this.settings = undefined;
    clearTimeout(this.silence);
    window.removeEventListener('message', this.onMessage);
    this.frame?.remove();
    this.frame = undefined;
    this.awake = false;
    this.waiting = [];
    this.captures.forEach((resolve) => resolve(null));
    this.captures.clear();
    this.loading = null;
    this.perf = null;
  }

  dispose(): void {
    this.teardown();
  }

  private apply(next: Ride3dSettings): void {
    const now = this.settings;
    const keys = Object.keys(next) as (keyof Ride3dSettings)[];
    if (now && keys.every((key) => next[key] === now[key])) return;
    this.settings = next;
    this.send({ type: 'settings', settings: next });
  }

  private send(message: object): void {
    if (this.awake) this.post(message);
    else this.waiting.push(message);
  }

  private post(message: object): void {
    this.frame?.contentWindow?.postMessage(JSON.stringify(message), location.origin);
  }

  private hear(event: MessageEvent): void {
    if (event.origin !== location.origin || event.source !== this.frame?.contentWindow) return;
    if (event.data?.koval !== 'ride3d') return;
    const reply = event.data as Ride3dReply;
    this.listenFor();
    switch (reply.type) {
      case 'awake':
        this.awake = true;
        this.waiting.splice(0).forEach((message) => this.post(message));
        break;
      case 'progress':
        this.progress(reply.step, reply.done);
        break;
      case 'drawn':
        clearTimeout(this.silence);
        this.loading = null;
        this.onChange();
        break;
      case 'gust':
        this.onGust(reply.seconds);
        break;
      case 'wonder':
        if (isWonder(reply.kind)) this.onWonder(reply.kind);
        break;
      case 'capture': {
        const resolve = this.captures.get(reply.id);
        if (typeof resolve === 'function') resolve(reply.data);
        break;
      }
      case 'perf':
        this.perf = { ...reply.report, quality: this.activeQuality ?? 'high' };
        this.onChange();
        break;
      case 'failed':
        this.fail(reply.why ?? 'unknown');
    }
  }

  private progress(step: LoadingStep, done: number): void {
    if (this.loading === null) return;
    this.step = step;
    this.loading = Math.max(this.loading, loadedShare(step, done));
    this.onChange();
  }

  /** While it loads the frame must keep talking; once it draws there is nothing to wait for. */
  private listenFor(): void {
    clearTimeout(this.silence);
    if (this.loading === null) return;
    this.silence = setTimeout(() => {
      // A page nobody looks at draws nothing: its frame is not stuck, only asleep.
      if (document.hidden) this.listenFor();
      else this.fail('no answer');
    }, SILENCE_MS);
  }

  private fail(why: string): void {
    this.teardown();
    this.onFail(why);
  }
}

function bits(outfits: readonly OutfitId[]): number {
  return outfits.reduce((sum, id) => sum | OUTFIT[id], 0);
}
