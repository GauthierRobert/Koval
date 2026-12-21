/**
 * The horizon of the WebGL prototype. The three ranges are drawn per pixel by the sky shader
 * from `ridge()` (the same function here and in GLSL), shaped by the region: jagged and
 * snow-capped in the mountains, low and long over the polder, flat-topped buttes in the
 * desert. What stands on them is baked once per region and light, in two layers around the
 * whole circle of the horizon:
 * - the landmark (the game's own `paintLandmarks`: windmill, horn, lighthouse, castle…),
 *   between the far range and the middle one, which hides its foot;
 * - the skyline: small flat drawings from the scenery sheet (windmills, cypresses, pines, a
 *   village, cacti…) standing on the near range's crest.
 * The sky shader samples them by angle around the viewer, as it draws the ranges.
 */
import { paintLandmarks } from '../sketch/sketch-landmarks';
import type { Look } from '../sketch/sketch-looks';
import type { Sheet } from './gl-art';
import { MIRRORED, treeFor } from './gl-trees';

/** The panorama is this many times its height tall in each layer (the landmark rises high). */
export const LAYER_H = 1.3;
/** Share of the screen's height the ranges may take above the horizon (as SketchRenderer). */
export const PANORAMA_H = 0.2;

export interface RidgeStyle {
  rough: number;
  plateau: number;
  sharp: number;
}

export function ridgeStyle(look: Look): RidgeStyle {
  const h = look.hills.height;
  return {
    rough: look.hills.snow ? 1.8 : look.skyline === 'buttes' ? 0.4 : h < 0.2 ? 0.45 : 1,
    plateau: look.skyline === 'buttes' ? 0.55 : 0,
    sharp: 1 + 0.4 * h,
  };
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** A range's skyline at angle `a`, 0..1: sines of whole periods, so it closes around. */
export function ridge(
  a: number,
  seed: number,
  sharp: number,
  rough: number,
  plateau: number,
): number {
  let r =
    0.5 +
    0.22 * Math.sin(a * 3 + seed) +
    0.16 * Math.sin(a * 7 + seed * 2.1) +
    rough *
      (0.08 * Math.sin(a * 17 + seed * 3.7) +
        0.04 * Math.sin(a * 41 + seed * 1.3) +
        0.025 * Math.sin(a * 89 + seed * 0.7));
  r = Math.pow(Math.min(1, Math.max(0, r)), sharp);
  if (plateau > 0) r = r * 0.15 + (0.85 - r * 0.15) * smoothstep(plateau - 0.04, plateau + 0.01, r);
  return r;
}

export const RIDGE_GLSL = /* glsl */ `
float ridge(float a, float seed, float sharp, float rough, float plateau) {
  float r = 0.5 + 0.22 * sin(a * 3.0 + seed) + 0.16 * sin(a * 7.0 + seed * 2.1)
    + rough * (0.08 * sin(a * 17.0 + seed * 3.7) + 0.04 * sin(a * 41.0 + seed * 1.3)
    + 0.025 * sin(a * 89.0 + seed * 0.7));
  r = pow(clamp(r, 0.0, 1.0), sharp);
  if (plateau > 0.0) r = r * 0.15 + (0.85 - r * 0.15) * smoothstep(plateau - 0.04, plateau + 0.01, r);
  return r;
}
// Heights above the horizon of the three ranges, in panorama heights.
float farTop(float a, vec3 st) { return 0.25 + 0.75 * ridge(a, 1.7, st.z, st.x, st.y); }
float midTop(float a, vec3 st) { return 0.6 * (0.2 + 0.8 * ridge(a, 4.2, 1.0, st.x * 0.8, st.y)); }
float nearTop(float a, vec3 st) { return 0.32 * (0.2 + 0.8 * ridge(a, 8.9, 0.9, st.x * 0.6, 0.0)); }
`;

export function nearTop(a: number, st: RidgeStyle): number {
  return 0.32 * (0.2 + 0.8 * ridge(a, 8.9, 0.9, st.rough * 0.6, 0));
}

/** Seeded spots around the circle, 0..1. */
function spots(count: number, seed: number): number[] {
  let s = seed * 7919 + 13;
  const next = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: count }, next);
}

interface Planting {
  kinds: string[];
  count: number;
  /** Size in panorama heights, and how many stand together. */
  size: number;
  group: number;
  seed: number;
}

/** What stands on the near crest, by the region's skyline. */
function plantings(look: Look): Planting[] {
  switch (look.skyline) {
    case 'windmills':
      return [
        { kinds: ['windmill'], count: 6, size: 0.42, group: 1, seed: 3 },
        { kinds: ['tree', 'willow', 'poplar'], count: 12, size: 0.16, group: 3, seed: 9 },
        { kinds: ['house', 'barn'], count: 5, size: 0.14, group: 2, seed: 21 },
      ];
    case 'cypresses':
      return [
        { kinds: ['cypress'], count: 16, size: 0.26, group: 5, seed: 4 },
        { kinds: ['villa', 'house'], count: 3, size: 0.16, group: 3, seed: 11 },
      ];
    case 'forest':
      return [
        { kinds: ['tree', 'oak', 'pine'], count: 40, size: 0.2, group: 6, seed: 6 },
        { kinds: ['church', 'ruin', 'castle'], count: 3, size: 0.3, group: 1, seed: 7 },
      ];
    case 'pines':
      return [
        { kinds: ['pine'], count: 26, size: 0.24, group: 6, seed: 8 },
        { kinds: ['chalet'], count: 3, size: 0.16, group: 1, seed: 13 },
      ];
    case 'villages':
      return [
        {
          kinds: ['house', 'cottage', 'church', 'house', 'villa', 'barn', 'cottage'],
          count: 5,
          size: 0.17,
          group: 5,
          seed: 5,
        },
        { kinds: ['tree', 'oak'], count: 14, size: 0.16, group: 3, seed: 12 },
      ];
    case 'buttes':
      return [{ kinds: ['cactus'], count: 24, size: 0.16, group: 2, seed: 14 }];
    case 'jungle':
      return [{ kinds: ['kapok', 'palm', 'banana'], count: 40, size: 0.26, group: 5, seed: 17 }];
    case 'seracs':
      return [{ kinds: ['serac'], count: 26, size: 0.22, group: 2, seed: 19 }];
    default:
      return [];
  }
}

export interface PanoramaLayers {
  canvas: HTMLCanvasElement;
  key: string;
}

/**
 * Bakes the landmark (top half) and skyline (bottom half) of `look` for a screen whose focal
 * length is `focalPx` and panorama height `panH` CSS px: canvas pixels stand for the same
 * size across and up, so drawings keep their shape.
 */
export function bakePanorama(
  look: Look,
  scenery: Sheet,
  focalPx: number,
  panH: number,
  maxWidth: number,
  key: string,
): PanoramaLayers {
  const steps = panoramaSteps(look, scenery, focalPx, panH, maxWidth, key);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * The same bake in small steps (the landmark, then each planting of the skyline, then the
 * wash), so the renderer can bake the horizon of the next region between frames.
 */
export function* panoramaSteps(
  look: Look,
  scenery: Sheet,
  focalPx: number,
  panH: number,
  maxWidth: number,
  key: string,
): Generator<void, PanoramaLayers> {
  const width = Math.min(8192, maxWidth);
  const perPx = width / (Math.PI * 2) / focalPx; // canvas px per screen px
  const panPx = panH * perPx;
  const layerPx = Math.ceil(LAYER_H * panPx);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = layerPx * 2;
  const ctx = canvas.getContext('2d')!;
  const st = ridgeStyle(look);

  // The landmark: its foot a little above the horizon, behind the middle range.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, layerPx);
  ctx.clip();
  paintLandmarks(ctx, look, width, layerPx, () => layerPx - 0.08 * panPx);
  ctx.restore();
  yield;

  // The skyline, standing on the near crest.
  const horizon = layerPx * 2;
  const has = (k: string) => scenery.cells.has(k);
  for (const p of plantings(look)) {
    spots(p.count, p.seed).forEach((u, i) => {
      for (let g = 0; g < p.group; g++) {
        const at = u + (g - p.group / 2) * (0.0035 + 0.002 * spots(1, p.seed + i * 7 + g)[0]);
        // Each tree one of its kind's many drawings; the buildings in turn, one church a
        // village at most, so no two skylines are the same.
        const base = p.kinds[(i * 3 + g + p.seed) % p.kinds.length];
        const kind = treeFor(base, i * 37 + g * 5 + p.seed, g + i, has);
        const cell = scenery.cells.get(kind);
        if (!cell) continue;
        const sheet = scenery.pages[cell.page];
        const a = at * Math.PI * 2;
        const crest = horizon - nearTop(a, st) * panPx + 0.02 * panPx;
        const tall = p.size * panPx * (0.75 + 0.5 * spots(1, p.seed * 3 + i + g * 11)[0]);
        const sw = (cell.u1 - cell.u0) * sheet.width;
        const sh = (cell.v1 - cell.v0) * sheet.height;
        // 100 drawing units are the drawing's height; its foot (0, 0) stands on the crest.
        const k = tall / 100;
        const built = !MIRRORED.has(base);
        const w =
          (cell.box[2] - cell.box[0]) * k * (built ? 0.8 + 0.45 * spots(1, i * 5 + g)[0] : 1);
        const h = (cell.box[3] - cell.box[1]) * k;
        const left = at * width + cell.box[0] * k * (w / ((cell.box[2] - cell.box[0]) * k));
        const top = crest + cell.box[1] * k;
        for (const dx of [0, -width, width])
          ctx.drawImage(
            sheet,
            cell.u0 * sheet.width,
            cell.v0 * sheet.height,
            sw,
            sh,
            left + dx,
            top,
            w,
            h,
          );
      }
    });
    yield;
  }
  // Far away: washed toward the near range's colour, as the air does.
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = look.hills.near;
  ctx.fillRect(0, layerPx, width, layerPx);
  // (a landmark lightly: the shader's air and blue deepen it as they do the ranges, so it
  // stays a painted silhouette with its light and shade, not a pale ghost)
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = look.haze;
  ctx.fillRect(0, 0, width, layerPx);
  ctx.restore();
  return { canvas, key };
}
