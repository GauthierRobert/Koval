/**
 * How finely the sketch is drawn, and the watchdog that makes it coarser when frames come
 * too slowly. Four tiers, as in the menu (the finest, `ultra`, draws no more pixels than
 * `high`: it fills the landscape, see `Detail.rich`): on `auto` the game starts from what the machine
 * looks like and steps down by itself. Once frames have come on time for a while it tries
 * the finer picture again (`ClimbBack`): a machine that was busy for a moment (another tab,
 * a download) used to stay blurred for the rest of the ride. A try that fails makes the next
 * one wait twice as long: a picture that keeps changing sharpness is worse than a soft one.
 */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export type QualityPreference = QualityLevel | 'auto';

/**
 * Frame-rate cap: `auto` draws 60 frames a second, 30 on a phone or while the laptop runs on
 * battery. A phone's picture is fine at 30, and at 60 most phones had to give up detail (or
 * heat up) to keep the pace.
 */
export type FrameRatePreference = 'auto' | 30 | 60;
export const FRAME_RATES: readonly FrameRatePreference[] = ['auto', 60, 30];

export function frameRateFor(
  preference: FrameRatePreference,
  onBattery: boolean,
  mobile = false,
): number {
  if (preference === 'auto') return onBattery || mobile ? 30 : 60;
  return preference;
}

/**
 * On a phone the picture is only made coarser when frames fall toward this many a second:
 * between its 30 and this, a full picture a little slow beats a coarse one on time.
 */
export const PHONE_FLOOR_FPS = 15;

export interface QualitySettings {
  /** Most device pixels per CSS pixel, and most pixels drawn in all. */
  maxPixelRatio: number;
  maxPixels: number;
  /** How far the road is drawn, metres. */
  drawM: number;
  /** Furrows, grass, fences and far scenery. */
  extras: boolean;
  /** The full landscape: copses far out in the fields, flowers in the meadows (`Detail.rich`). */
  rich: boolean;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  ultra: { maxPixelRatio: 2, maxPixels: 3_700_000, drawM: 1500, extras: true, rich: true },
  high: { maxPixelRatio: 2, maxPixels: 3_700_000, drawM: 1500, extras: true, rich: false },
  medium: { maxPixelRatio: 1.25, maxPixels: 2_100_000, drawM: 1200, extras: true, rich: false },
  low: { maxPixelRatio: 1, maxPixels: 1_000_000, drawM: 800, extras: false, rich: false },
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

/**
 * The tier a machine starts on: old or small ones start lower, and the best ones (eight
 * cores and, where the browser tells, 8 GB: a recent computer, a flagship phone) get the
 * full landscape. A phone that does not tell its memory stays on the middle tier.
 */
export function classifyDevice({ cores, memoryGb, mobile }: DeviceInfo): QualityLevel {
  if (cores <= 2 || (memoryGb !== undefined && memoryGb <= 2)) return 'low';
  const plenty = memoryGb === undefined ? !mobile : memoryGb >= 8;
  if (cores >= 8 && plenty) return 'ultra';
  if (mobile || cores <= 4 || (memoryGb !== undefined && memoryGb <= 4)) return 'medium';
  return 'high';
}

/** True on a phone or a tablet, as far as the browser says. */
export function isMobile(): boolean {
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
}

export function detectQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return classifyDevice({
    cores: nav.hardwareConcurrency || 4,
    memoryGb: nav.deviceMemory,
    mobile: isMobile(),
  });
}

export function lowerQuality(level: QualityLevel): QualityLevel | null {
  return TIERS[TIERS.indexOf(level) - 1] ?? null;
}

/** The tier above `level`, no higher than `ceiling`; null when there is none. */
export function higherQuality(level: QualityLevel, ceiling: QualityLevel): QualityLevel | null {
  const next = TIERS[TIERS.indexOf(level) + 1];
  return next && TIERS.indexOf(next) <= TIERS.indexOf(ceiling) ? next : null;
}

const TIERS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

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
/** Frames are judged slow this much above a floor (see `FrameWatch.sample`): 18 a second for 15. */
const FLOOR_SPARE = 1.2;
/** A window whose frames took no more than this much longer than asked came on time. */
const ON_TIME = 1.12;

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
  /** For how long frames have come on time, window after window, ms (see `ClimbBack`). */
  onTimeMs = 0;

  reset(): void {
    this.frames = 0;
    this.total = 0;
    this.strikes = 0;
    this.settle = SETTLE_MS;
    this.onTimeMs = 0;
  }

  /**
   * Call once per drawn frame with the time since the previous one (ms) and the rate asked
   * for. True when the device cannot keep up: lower the quality. `paceMs`: frames cannot come
   * sooner than this, whatever is drawn (a 30 Hz screen, a phone saving its battery).
   * `floorFps`: frames are only judged slow as they fall toward this many a second (a phone,
   * see `PHONE_FLOOR_FPS`), with a fifth to spare; they still have to come at the rate asked
   * for before a finer picture is tried.
   */
  sample(frameMs: number, targetFps: number, paceMs = 0, floorFps = 0): boolean {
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
    const span = this.total;
    this.frames = 0;
    this.total = 0;
    const asked = Math.max(1000 / targetFps, paceMs);
    const late = mean / asked;
    const slow = floorFps > 0 ? Math.max(SLOW, 1000 / (floorFps * FLOOR_SPARE) / asked) : SLOW;
    this.onTimeMs = late <= ON_TIME ? this.onTimeMs + span : 0;
    this.farBehind = late > (FAR_BEHIND * slow) / SLOW;
    this.strikes = late > slow ? this.strikes + (this.farBehind ? 2 : 1) : 0;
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

/** Frames have to come on time for this long before a finer picture is tried, ms. */
const CLIMB_AFTER_MS = 10_000;
/** A try that had to be undone within this long failed: the machine is not up to it, ms. */
const TRIAL_MS = 25_000;
/** After a failed try the next one waits this many times longer, up to `CLIMB_AFTER_MOST_MS`. */
const BACK_OFF = 2;
const CLIMB_AFTER_MOST_MS = 320_000;

/**
 * Decides when the picture, made coarser because frames came late, may be made finer again:
 * after frames have come on time for a while, one step at a time, up to the picture the ride
 * started with. With hysteresis: a step up that has to be undone soon after doubles the wait
 * before the next try, so a machine that really is too slow is asked again less and less
 * often (after 10 s, 20 s, 40 s... then every five minutes) instead of flickering between two
 * pictures. Pure: times are passed in.
 */
export class ClimbBack {
  private wait = CLIMB_AFTER_MS;
  private triedAt = Number.NEGATIVE_INFINITY;

  /**
   * The picture to try next when frames have come on time for `onTimeMs`, or null: not yet,
   * or `now` is already the finest allowed (`ceiling` at full size).
   */
  next(onTimeMs: number, now: PictureSize, ceiling: QualityLevel): PictureSize | null {
    if (onTimeMs < this.wait) return null;
    // Two steps of shrinking are undone at once: each alone is hard to tell from the other.
    if (now.shrink < 1) {
      const shrink = now.shrink / (SHRINK_STEP * SHRINK_STEP);
      return { quality: now.quality, shrink: shrink > 0.95 ? 1 : shrink };
    }
    const quality = higherQuality(now.quality, ceiling);
    return quality && { quality, shrink: 1 };
  }

  /** A finer picture is on screen from `at` (ms). */
  tried(at: number): void {
    this.triedAt = at;
  }

  /** Frames came late at `at` (ms) and the picture is made coarser. */
  failed(at: number): void {
    if (at - this.triedAt <= TRIAL_MS)
      this.wait = Math.min(CLIMB_AFTER_MOST_MS, this.wait * BACK_OFF);
    this.triedAt = Number.NEGATIVE_INFINITY;
  }

  /** A tier picked by hand, another ride: start afresh. */
  reset(): void {
    this.wait = CLIMB_AFTER_MS;
    this.triedAt = Number.NEGATIVE_INFINITY;
  }
}

/**
 * Detail the sprite sheet gave up is tried again after this long without filling up, ms:
 * the first wait, and the longest once tries have failed. A try has failed when the sheet
 * is crowded again within `FINER_TOO_SOON_MS`.
 */
const FINER_AFTER_MS = [20_000, 320_000] as const;
const FINER_TOO_SOON_MS = 15_000;

/**
 * Whether the largest drawings should be inked coarser or finer, from what the sprite sheet
 * went through. Tidied and still mostly in use, it is too small for this much detail:
 * coarser. What a crowded village cost is given back further down the road, once the sheet
 * has gone a while without filling up; given back too soon (it is crowded again at once),
 * the next try waits twice as long, so a road that needs the coarser drawings settles on
 * them instead of trying again and again. Pure.
 */
export class SheetWatch {
  private calmSince: number | null = null;
  private finerAt = Number.NEGATIVE_INFINITY;
  private wait: number = FINER_AFTER_MS[0];

  /**
   * Call once per frame. `tidied`: the sheet filled up and was tidied since the last call;
   * `crowded`: it was still mostly in use afterwards.
   */
  step(
    now: number,
    tidied: boolean,
    crowded: boolean,
    paused: boolean,
  ): 'coarser' | 'finer' | null {
    this.calmSince ??= now;
    if (!tidied) {
      // A stopped ride says nothing of the road: the wait starts again when it moves on.
      if (paused) this.calmSince = now;
      if (now - this.calmSince < this.wait) return null;
      this.calmSince = now;
      this.finerAt = now;
      return 'finer';
    }
    this.calmSince = now;
    if (!crowded) return null;
    const tooSoon = now - this.finerAt < FINER_TOO_SOON_MS;
    this.wait = tooSoon ? Math.min(FINER_AFTER_MS[1], this.wait * 2) : FINER_AFTER_MS[0];
    return 'coarser';
  }

  /** Nothing was left to give back: no try was made, so none can fail. */
  atFinest(): void {
    this.finerAt = Number.NEGATIVE_INFINITY;
  }
}
