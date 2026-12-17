/**
 * How finely the sketch is drawn, and the watchdog that makes it coarser when frames come
 * too slowly. Three tiers, as in the menu: on `auto` the game starts from what the machine
 * looks like and steps down by itself; it never steps back up during a ride (a picture that
 * keeps changing sharpness is worse than a slightly soft one).
 */
export type QualityLevel = 'low' | 'medium' | 'high';
export type QualityPreference = QualityLevel | 'auto';

/** Frame-rate cap: `auto` draws 60 frames a second, 30 while the laptop runs on battery. */
export type FrameRatePreference = 'auto' | 30 | 60;
export const FRAME_RATES: readonly FrameRatePreference[] = ['auto', 60, 30];

export function frameRateFor(preference: FrameRatePreference, onBattery: boolean): number {
  if (preference === 'auto') return onBattery ? 30 : 60;
  return preference;
}

export interface QualitySettings {
  /** Most device pixels per CSS pixel, and most pixels drawn in all. */
  maxPixelRatio: number;
  maxPixels: number;
  /** How far the road is drawn, metres. */
  drawM: number;
  /** Furrows, grass, fences and far scenery. */
  extras: boolean;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  high: { maxPixelRatio: 2, maxPixels: 3_700_000, drawM: 1500, extras: true },
  medium: { maxPixelRatio: 1.25, maxPixels: 2_100_000, drawM: 1200, extras: true },
  low: { maxPixelRatio: 1, maxPixels: 1_000_000, drawM: 800, extras: false },
};

/** Device pixels per CSS pixel to draw with on a `width` × `height` stage. */
export function pixelRatioFor(
  quality: Pick<QualitySettings, 'maxPixelRatio' | 'maxPixels'>,
  width: number,
  height: number,
  devicePixelRatio: number,
): number {
  const budget = Math.sqrt(quality.maxPixels / Math.max(1, width * height));
  return Math.max(0.5, Math.min(devicePixelRatio, quality.maxPixelRatio, budget));
}

export interface DeviceInfo {
  cores: number;
  /** Gigabytes, as the browser rounds it (undefined: not told). */
  memoryGb?: number;
  mobile: boolean;
}

/** The tier a machine starts on: old or small ones start lower. */
export function classifyDevice({ cores, memoryGb, mobile }: DeviceInfo): QualityLevel {
  if (cores <= 2 || (memoryGb !== undefined && memoryGb <= 2)) return 'low';
  if (mobile || cores <= 4 || (memoryGb !== undefined && memoryGb <= 4)) return 'medium';
  return 'high';
}

export function detectQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return classifyDevice({
    cores: nav.hardwareConcurrency || 4,
    memoryGb: nav.deviceMemory,
    mobile: /Android|iPhone|iPad|Mobile/i.test(nav.userAgent),
  });
}

export function lowerQuality(level: QualityLevel): QualityLevel | null {
  return level === 'high' ? 'medium' : level === 'medium' ? 'low' : null;
}

const TIERS: readonly QualityLevel[] = ['low', 'medium', 'high'];

/** The lower of two tiers (`b` may be missing). */
export function lowestOf(a: QualityLevel, b?: QualityLevel): QualityLevel {
  return b && TIERS.indexOf(b) < TIERS.indexOf(a) ? b : a;
}

/** Frames are judged over windows of this long: a slow machine is found out in seconds. */
const WINDOW_MS = 2000;
/** A window is slow when its frames took this much longer than asked. */
const SLOW = 1.3;
/** This many slow windows in a row: step down. A slow window or two is a hiccup. */
const STRIKES = 3;
/** Frames this much longer than asked: far behind. It counts double and steps down further. */
const FAR_BEHIND = 2.2;
/** After a change, frames are not judged for a while: baking the drawings again is slow. */
const SETTLE_MS = 2500;

/** Watches frame times and says when the picture should be made coarser. */
export class FrameWatch {
  private frames = 0;
  private total = 0;
  private strikes = 0;
  private settle = SETTLE_MS;
  /** The last step down was asked by a machine far behind: one step will not be enough. */
  farBehind = false;
  /** Mean frame time of the last window judged, ms. */
  mean = 0;

  reset(): void {
    this.frames = 0;
    this.total = 0;
    this.strikes = 0;
    this.settle = SETTLE_MS;
  }

  /**
   * Call once per drawn frame with the time since the previous one (ms) and the rate asked
   * for. True when the device cannot keep up: lower the quality. `paceMs`: frames cannot come
   * sooner than this, whatever is drawn (a 30 Hz screen, a phone saving its battery).
   */
  sample(frameMs: number, targetFps: number, paceMs = 0): boolean {
    // A gap (tab in the background, a pause) says nothing about the machine.
    if (!(frameMs > 0 && frameMs < 1000)) return false;
    if (this.settle > 0) {
      this.settle -= frameMs;
      return false;
    }
    this.total += frameMs;
    this.frames++;
    if (this.total < WINDOW_MS) return false;
    const mean = (this.mean = this.total / this.frames);
    this.frames = 0;
    this.total = 0;
    const late = mean / Math.max(1000 / targetFps, paceMs);
    this.farBehind = late > FAR_BEHIND;
    this.strikes = late > SLOW ? this.strikes + (this.farBehind ? 2 : 1) : 0;
    if (this.strikes < STRIKES) return false;
    this.reset();
    return true;
  }
}

/** A coarser picture must bring frames this much sooner, or it was not the picture. */
const GAIN = 0.9;
/** This many steps down without that gain: the screen sets the pace, not the machine. */
const PROBES = 2;

export interface PictureSize {
  quality: QualityLevel;
  /** Share of the tier's pixels drawn, a side. */
  shrink: number;
}

/**
 * Tells a slow machine from a slow screen. Frames that come late usually mean the machine
 * cannot keep up, and a coarser picture helps. But a 30 Hz screen, or a phone saving its
 * battery, hands frames out at its own pace whatever is drawn: when steps down bring them
 * no sooner, the picture should go back to what it was.
 */
export class PaceProbe {
  private from: (PictureSize & { mean: number; misses: number }) | null = null;

  /**
   * Call when frames were judged slow, with their mean time (ms) and the picture drawn.
   * Null: make it coarser. Otherwise the picture to go back to: coarser ones were no faster.
   */
  judge(mean: number, now: PictureSize): PictureSize | null {
    const from = this.from;
    if (!from || mean < from.mean * GAIN) {
      this.from = { ...now, mean, misses: 0 };
      return null;
    }
    if (++from.misses < PROBES) return null;
    this.from = null;
    return { quality: from.quality, shrink: from.shrink };
  }

  reset(): void {
    this.from = null;
  }
}

/** On the lowest tier a struggling machine draws fewer pixels, down to this share a side. */
export const MIN_SHRINK = 0.5;
export const SHRINK_STEP = 0.8;
