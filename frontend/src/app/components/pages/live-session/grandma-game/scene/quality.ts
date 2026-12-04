/**
 * Graphics quality tiers so the game runs on anything from an old office laptop to a
 * gaming PC. The initial tier is guessed from the device, then an FPS governor steps
 * down (render scale first, then tier) if frames are too slow.
 */

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  maxPixelRatio: number;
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
  /** Octaves of noise in the procedural sky clouds. */
  skyDetail: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    level: 'low',
    maxPixelRatio: 1,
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
    grass: 2500,
    skyDetail: 3,
  },
  medium: {
    level: 'medium',
    maxPixelRatio: 1.5,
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
    skyDetail: 4,
  },
  high: {
    level: 'high',
    maxPixelRatio: 2,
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
    grass: 24000,
    skyDetail: 5,
  },
};

export type QualityPreference = QualityLevel | 'auto';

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
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(nav.userAgent);
  const renderer = gpuRenderer();

  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) return 'low';
  if (mobile || cores <= 2 || memory <= 2) return 'low';
  if (/intel|mali|adreno|powervr|apple gpu/i.test(renderer) || cores <= 4) return 'medium';
  return 'high';
}

function gpuRenderer(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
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
 * Watches frame times. Suggests a lower render scale after sustained slow frames,
 * and finally a lower tier. Never raises quality on its own (avoids oscillation).
 */
export class FpsGovernor {
  private window: number[] = [];
  private cooldown = 3;
  renderScale = 1;

  /** Returns 'scale' or 'tier' when an adjustment is needed. */
  sample(dt: number): 'scale' | 'tier' | null {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
      return null;
    }
    this.window.push(dt);
    if (this.window.length < 90) return null;
    const avg = this.window.reduce((a, b) => a + b, 0) / this.window.length;
    this.window = [];
    if (avg < 1 / 40) return null;
    this.cooldown = 3;
    if (this.renderScale > 0.6) {
      this.renderScale = Math.max(0.6, this.renderScale - 0.15);
      return 'scale';
    }
    this.renderScale = 1;
    return 'tier';
  }

  reset(): void {
    this.window = [];
    this.cooldown = 3;
    this.renderScale = 1;
  }
}
