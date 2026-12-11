/**
 * Graphics quality tiers so the game runs on anything from an old office laptop to a
 * gaming PC. The initial tier is guessed from the device, then an FPS governor steps
 * down (render scale first, then tier) if frames are too slow.
 */

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  maxPixelRatio: number;
  /**
   * Most pixels drawn per frame, whatever the screen: a 4K or HiDPI laptop panel would
   * otherwise render four times a 1080p one for a picture that looks the same from the saddle.
   */
  maxPixels: number;
  antialias: boolean;
  shadows: boolean;
  /** Vertices per side of the background terrain grid. */
  terrainGrid: number;
  /** Multiplier on scenery density. */
  sceneryDensity: number;
  /** Camera far plane / fog distance multiplier. */
  viewDistance: number;
  clouds: number;
  particles: number;
  /** Shadow map resolution (0 = no shadow maps; blob shadows are always drawn). */
  shadowMapSize: number;
  /** Trees and buildings cast shadows too (expensive), not just the riders. */
  sceneryShadows: boolean;
  /** none = direct render; grade = colour grade + vignette; full = grade + bloom. */
  postFx: 'none' | 'grade' | 'full';
  /** Wind-blown grass tufts around the rider (0 = off). */
  grass: number;
  /** Blades per tuft: most of the triangles on screen are grass. */
  grassBlades: number;
  /** Lowest render scale the FPS governor may fall to on this tier. */
  minRenderScale: number;
  /** Side of the baked cloud noise texture, in pixels (a power of two). */
  skyDetail: number;
  /** Matte/glossy (Lambert/Phong) shading instead of PBR: far cheaper per pixel. */
  liteShading: boolean;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    level: 'low',
    maxPixelRatio: 1,
    maxPixels: 2_100_000,
    antialias: false,
    shadows: false,
    terrainGrid: 96,
    sceneryDensity: 0.35,
    viewDistance: 0.6,
    clouds: 6,
    particles: 300,
    shadowMapSize: 0,
    sceneryShadows: false,
    postFx: 'none',
    grass: 1200,
    grassBlades: 6,
    skyDetail: 512,
    minRenderScale: 0.5,
    liteShading: true,
  },
  medium: {
    level: 'medium',
    maxPixelRatio: 1.5,
    maxPixels: 2_800_000,
    antialias: true,
    shadows: true,
    terrainGrid: 170,
    sceneryDensity: 0.75,
    viewDistance: 0.9,
    clouds: 14,
    particles: 800,
    shadowMapSize: 1024,
    sceneryShadows: false,
    postFx: 'grade',
    grass: 10000,
    grassBlades: 8,
    skyDetail: 1024,
    minRenderScale: 0.7,
    liteShading: false,
  },
  high: {
    level: 'high',
    maxPixelRatio: 2,
    maxPixels: 3_700_000,
    antialias: true,
    shadows: true,
    terrainGrid: 240,
    sceneryDensity: 1,
    viewDistance: 1,
    clouds: 24,
    particles: 1600,
    shadowMapSize: 2048,
    sceneryShadows: true,
    postFx: 'full',
    grass: 20000,
    grassBlades: 10,
    skyDetail: 1024,
    minRenderScale: 0.7,
    liteShading: false,
  },
};

export type QualityPreference = QualityLevel | 'auto';

/**
 * Device pixels per CSS pixel to render with: the screen's own ratio, capped by the tier
 * and by its pixel budget for a stage of `width` x `height` CSS pixels.
 */
export function pixelRatioFor(
  quality: Pick<QualitySettings, 'maxPixelRatio' | 'maxPixels'>,
  width: number,
  height: number,
  devicePixelRatio: number,
): number {
  const budget = Math.sqrt(quality.maxPixels / Math.max(1, width * height));
  return Math.min(devicePixelRatio, quality.maxPixelRatio, budget);
}

/** Frame-rate cap: `auto` draws 60 frames a second, 30 while the laptop runs on battery. */
export type FrameRatePreference = 'auto' | 30 | 60;
export const FRAME_RATES: readonly FrameRatePreference[] = ['auto', 60, 30];

export function frameRateFor(preference: FrameRatePreference, onBattery: boolean): number {
  if (preference === 'auto') return onBattery ? 30 : 60;
  return preference;
}

/** True when the browser can create a WebGL2 context (required by Three.js). */
export function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    const ok = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/** Best-effort guess of what the device can handle, without rendering anything. */
export function detectQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return classifyDevice({
    renderer: gpuRenderer(),
    cores: nav.hardwareConcurrency ?? 4,
    memoryGb: nav.deviceMemory ?? 4,
    mobile: /Android|iPhone|iPad|Mobile/i.test(nav.userAgent),
  });
}

export interface DeviceInfo {
  /** Unmasked WebGL renderer string, e.g. "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 ...)". */
  renderer: string;
  cores: number;
  /** navigator.deviceMemory: rounded down and capped at 8 by browsers. */
  memoryGb: number;
  mobile: boolean;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render|microsoft basic/i;
/** Dedicated cards, and Apple silicon (Safari only says "Apple GPU"). */
const STRONG_GPU =
  /nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|arc\(tm\) a\d|arc a\d|apple m\d|apple gpu/i;
/** Older Intel HD/UHD and small mobile-class GPUs. */
const WEAK_GPU = /intel.*\b(hd|uhd) graphics|mali|adreno|powervr|videocore/i;

/**
 * Starts as high as the device plausibly allows: the FPS governor now steps a struggling
 * scene down in place within seconds, so guessing too high costs far less than a capable
 * laptop stuck on the low tier. Modern integrated GPUs (Iris Xe, Radeon 680M, Intel Arc)
 * on a well-equipped laptop start on high.
 */
export function classifyDevice({ renderer, cores, memoryGb, mobile }: DeviceInfo): QualityLevel {
  if (SOFTWARE_GPU.test(renderer)) return 'low';
  if (mobile || cores <= 2 || memoryGb <= 2) return 'low';
  if (STRONG_GPU.test(renderer)) return cores >= 6 ? 'high' : 'medium';
  if (WEAK_GPU.test(renderer)) return cores >= 8 && memoryGb >= 8 ? 'medium' : 'low';
  // Other integrated GPUs (Iris Xe, Radeon Graphics, Intel Arc) or an unknown string.
  if (cores >= 8 && memoryGb >= 8) return 'high';
  return cores <= 4 ? 'low' : 'medium';
}

function gpuRenderer(): string {
  try {
    // Ask for the same GPU the game's renderer asks for: on dual-GPU laptops a default
    // context can report the integrated chip while the game runs on the dedicated one.
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info
      ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return String(name ?? '');
  } catch {
    return '';
  }
}

export function lowerQuality(level: QualityLevel): QualityLevel | null {
  if (level === 'high') return 'medium';
  if (level === 'medium') return 'low';
  return null;
}

/**
 * Below this frame rate the governor steps the render scale (then the tier) down. Kept
 * under 30: battery saver modes and some laptop panels cap the browser at 30 frames per
 * second however fast the GPU is, and a 30 FPS ride on high looks better than 60 on low.
 */
const TARGET_FPS = 27;
/** Frame times are averaged over this many seconds before any decision. */
const WINDOW_S = 2;
/** Seconds to wait after a change (or at start) before judging again: shaders warm up. */
const SETTLE_S = 3;

/**
 * Watches frame times. Suggests a lower render scale after sustained slow frames, and
 * finally a lower tier. Judged over wall-clock windows, so a machine running at 4 FPS gets
 * help within seconds instead of after hundreds of frames. Never raises quality on its own
 * (avoids oscillation).
 */
export class FpsGovernor {
  private elapsed = 0;
  private frames = 0;
  private settle = SETTLE_S;
  renderScale = 1;

  /** `minScale`: how far the resolution may drop before the tier is lowered instead. */
  constructor(private minScale = 0.6) {}

  /** Returns 'scale' or 'tier' when an adjustment is needed. */
  sample(dt: number): 'scale' | 'tier' | null {
    if (this.settle > 0) {
      this.settle -= dt;
      return null;
    }
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed < WINDOW_S || this.frames < 10) return null;
    const fps = this.frames / this.elapsed;
    this.elapsed = 0;
    this.frames = 0;
    if (fps >= TARGET_FPS) return null;
    this.settle = SETTLE_S;
    if (this.renderScale > this.minScale + 1e-3) {
      // Very slow frames take a bigger step so weak machines recover quickly.
      const step = fps < TARGET_FPS / 2 ? 0.25 : 0.15;
      this.renderScale = Math.max(this.minScale, this.renderScale - step);
      return 'scale';
    }
    return 'tier';
  }

  /**
   * `scale`: resolution to start from, e.g. the one this device settled on last ride, so a
   * weak machine does not spend the first seconds of every ride finding it again.
   */
  reset(minScale = this.minScale, scale = 1): void {
    this.minScale = minScale;
    this.elapsed = 0;
    this.frames = 0;
    this.settle = SETTLE_S;
    this.renderScale = Math.min(1, Math.max(minScale, scale));
  }
}
