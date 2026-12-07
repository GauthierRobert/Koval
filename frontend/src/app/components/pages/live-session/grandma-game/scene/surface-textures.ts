import * as THREE from 'three';
import { SeededRandom } from '../engine/seeded-random';
import { MapTheme } from '../maps/map-types';

/**
 * Procedural, tileable surface textures drawn on canvases at load time: no image assets
 * to download, and every map gets its own colours. Drawing them is the slowest part of a
 * scene build, so the canvases are kept for the whole visit: a rebuild (another quality
 * tier, a lost GPU context, the next ride) only wraps them in new textures. `textureWarmers`
 * draws them ahead of time, while the rider is still warming up.
 */

type Draw = (ctx: CanvasRenderingContext2D, size: number, rng: SeededRandom) => void;

/** Arch banners: finish line and the climber's polka dots. */
export const CHECKER = ['#ffffff', '#111111'] as const;
export const POLKA = ['#ffffff', '#d32f2f'] as const;

const drawn = new Map<string, HTMLCanvasElement | Uint8Array>();

function memo<T extends HTMLCanvasElement | Uint8Array>(key: string, make: () => T): T {
  let value = drawn.get(key) as T | undefined;
  if (!value) {
    value = make();
    drawn.set(key, value);
  }
  return value;
}

function canvas(key: string, size: number, seed: number, draw: Draw): HTMLCanvasElement {
  return memo(key, () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    draw(c.getContext('2d')!, size, new SeededRandom(seed));
    return c;
  });
}

/**
 * One drawing job per texture a map needs, to run one at a time in idle moments before the
 * ride (each takes a few to a few tens of milliseconds).
 */
export function textureWarmers(theme: MapTheme): (() => void)[] {
  return [
    grassDetail,
    rockDetail,
    macroVariation,
    () => asphalt(theme),
    cobbles,
    ...(theme.water ? [waterNormals] : []),
    softShadow,
    () => bannerTexture(CHECKER[0], CHECKER[1]),
    () => bannerTexture(POLKA[0], POLKA[1], true),
  ];
}

function texture(source: HTMLCanvasElement, srgb: boolean, anisotropy = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(source);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

/** Draws a shape at (x, y) and at its wrapped copies so the texture tiles seamlessly. */
function wrapped(
  size: number,
  x: number,
  y: number,
  r: number,
  paint: (x: number, y: number) => void,
) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const px = x + dx;
      const py = y + dy;
      if (px + r < 0 || py + r < 0 || px - r > size || py - r > size) continue;
      paint(px, py);
    }
  }
}

const grey = (v: number, a = 1) => {
  const g = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgba(${g},${g},${g},${a})`;
};

function blotches(
  ctx: CanvasRenderingContext2D,
  size: number,
  rng: SeededRandom,
  count: number,
  spread: number,
) {
  for (let i = 0; i < count; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(size * 0.04, size * 0.16);
    const v = 0.78 + rng.range(-spread, spread);
    wrapped(size, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, grey(v, 0.5));
      g.addColorStop(1, grey(v, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
}

/** Grass / meadow detail, near-white so it multiplies the terrain's biome colours. */
export function grassDetail(): THREE.CanvasTexture {
  return texture(
    canvas('grass', 512, 11, (ctx, size, rng) => {
      ctx.fillStyle = grey(0.8);
      ctx.fillRect(0, 0, size, size);
      blotches(ctx, size, rng, 40, 0.14);
      ctx.lineCap = 'round';
      for (let i = 0; i < 9000; i++) {
        const x = rng.range(0, size);
        const y = rng.range(0, size);
        const len = rng.range(3, 9);
        const a = rng.range(-0.5, 0.5) - Math.PI / 2;
        ctx.strokeStyle = grey(0.62 + rng.range(0, 0.4), 0.55);
        ctx.lineWidth = rng.range(0.8, 1.8);
        wrapped(size, x, y, len, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
          ctx.stroke();
        });
      }
    }),
    true,
  );
}

/** Large-scale variation used at a second scale to break up visible tiling. */
export function macroVariation(): THREE.CanvasTexture {
  return texture(
    canvas('macro', 256, 21, (ctx, size, rng) => {
      ctx.fillStyle = grey(0.86);
      ctx.fillRect(0, 0, size, size);
      blotches(ctx, size, rng, 60, 0.2);
    }),
    true,
    4,
  );
}

/** Weathered rock with strata, for steep slopes. */
export function rockDetail(): THREE.CanvasTexture {
  return texture(
    canvas('rock', 512, 31, (ctx, size, rng) => {
      ctx.fillStyle = grey(0.78);
      ctx.fillRect(0, 0, size, size);
      blotches(ctx, size, rng, 50, 0.2);
      for (let i = 0; i < 140; i++) {
        const y = rng.range(0, size);
        const x = rng.range(0, size);
        const w = rng.range(40, 200);
        ctx.strokeStyle = grey(rng.chance(0.5) ? 0.45 : 0.95, 0.35);
        ctx.lineWidth = rng.range(1, 3);
        wrapped(size, x, y, w, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.bezierCurveTo(
            px + w / 3,
            py + rng.range(-6, 6),
            px + (2 * w) / 3,
            py + rng.range(-6, 6),
            px + w,
            py,
          );
          ctx.stroke();
        });
      }
      for (let i = 0; i < 6000; i++) {
        ctx.fillStyle = grey(rng.range(0.4, 1), 0.25);
        ctx.fillRect(rng.range(0, size), rng.range(0, size), 2, 2);
      }
    }),
    true,
  );
}

export interface RoadTextures {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

/** Road surface across its full width: gravel verge, edge lines, asphalt, centre dashes. */
export function asphalt(theme: MapTheme): RoadTextures {
  const base = new THREE.Color(theme.road);
  const edge = new THREE.Color(theme.roadEdge);
  const line = `#${new THREE.Color(theme.roadLine).getHexString()}`;
  const W = 256;
  const H = 512;
  const key = `asphalt:${theme.road}:${theme.roadEdge}:${theme.roadLine}`;
  const draw = (bump: boolean) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const rng = new SeededRandom(5);
    ctx.fillStyle = bump ? grey(0.5) : `#${base.getHexString()}`;
    ctx.fillRect(0, 0, W, H);
    // Repaired patches and tyre-polished wheel tracks.
    for (let i = 0; i < 10; i++) {
      const x = rng.range(30, W - 60);
      const y = rng.range(0, H);
      ctx.fillStyle = bump ? grey(0.48, 0.5) : `rgba(0,0,0,${rng.range(0.05, 0.12)})`;
      ctx.fillRect(x, y, rng.range(20, 60), rng.range(30, 120));
    }
    if (!bump) {
      for (const x of [0.3, 0.7]) {
        const g = ctx.createLinearGradient(W * (x - 0.08), 0, W * (x + 0.08), 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(0,0,0,0.1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(W * (x - 0.08), 0, W * 0.16, H);
      }
    }
    // Aggregate grains.
    for (let i = 0; i < 26000; i++) {
      const v = rng.range(0, 1);
      ctx.fillStyle = bump
        ? grey(v, 0.6)
        : v > 0.5
          ? `rgba(255,255,255,${(v - 0.5) * 0.22})`
          : `rgba(0,0,0,${(0.5 - v) * 0.3})`;
      const s = rng.range(1, 2.5);
      ctx.fillRect(rng.range(0, W), rng.range(0, H), s, s);
    }
    // Gravel verges.
    for (const x0 of [0, W - 14]) {
      ctx.fillStyle = bump ? grey(0.55) : `#${edge.getHexString()}`;
      ctx.fillRect(x0, 0, 14, H);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = bump ? grey(rng.range(0.3, 1)) : grey(rng.range(0.3, 0.9), 0.5);
        ctx.fillRect(x0 + rng.range(0, 14), rng.range(0, H), 2, 2);
      }
    }
    // Paint: slightly raised in the bump map.
    ctx.fillStyle = bump ? grey(0.62) : line;
    ctx.fillRect(18, 0, 6, H);
    ctx.fillRect(W - 24, 0, 6, H);
    ctx.fillRect(W / 2 - 3, 0, 6, H * 0.45);
    if (!bump) {
      // Worn paint.
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = `#${base.getHexString()}`;
        const x = rng.chance(0.5) ? rng.range(18, 24) : rng.range(W / 2 - 3, W / 2 + 3);
        ctx.fillRect(x, rng.range(0, H), 1.5, 1.5);
      }
    }
    return c;
  };
  return {
    map: texture(
      memo(key, () => draw(false)),
      true,
      16,
    ),
    bump: texture(
      memo(key + ':bump', () => draw(true)),
      false,
      16,
    ),
  };
}

/** Rounded setts with dark joints ("pavé"), with matching relief. Tiled across the road. */
export function cobbles(): RoadTextures {
  const W = 256;
  const H = 256;
  const draw = (bump: boolean) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const rng = new SeededRandom(9);
    ctx.fillStyle = bump ? grey(0.12) : '#2e2a24';
    ctx.fillRect(0, 0, W, H);
    const rowH = 32;
    for (let y = 0; y < H; y += rowH) {
      let x = (y / rowH) % 2 ? -18 : 0;
      while (x < W) {
        const w = rng.range(28, 40);
        const cx = x + w / 2;
        const cy = y + rowH / 2;
        const g = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, w * 0.62);
        if (bump) {
          g.addColorStop(0, grey(0.95));
          g.addColorStop(1, grey(0.35));
        } else {
          const v = rng.range(0.3, 0.48);
          const warm = rng.range(-0.03, 0.04);
          g.addColorStop(
            0,
            `rgb(${(v + 0.08 + warm) * 255},${(v + 0.06) * 255},${(v + 0.03 - warm) * 255})`,
          );
          g.addColorStop(1, `rgb(${(v - 0.1) * 255},${(v - 0.11) * 255},${(v - 0.12) * 255})`);
        }
        ctx.fillStyle = g;
        // Draw wrapped copies so the texture tiles horizontally.
        for (const dx of [-W, 0, W]) {
          ctx.beginPath();
          ctx.roundRect(x + dx + 2, y + 2, w - 4, rowH - 4, 7);
          ctx.fill();
        }
        x += w;
      }
    }
    return c;
  };
  const map = texture(
    memo('cobbles', () => draw(false)),
    true,
    16,
  );
  const bump = texture(
    memo('cobbles:bump', () => draw(true)),
    false,
    16,
  );
  map.repeat.set(4, 4);
  bump.repeat.set(4, 4);
  return { map, bump };
}

/** Tileable ripple normal map (sum of periodic waves), animated by scrolling. */
export function waterNormals(): THREE.DataTexture {
  const size = 128;
  const t = new THREE.DataTexture(
    memo('water', () => rippleData(size)),
    size,
    size,
    THREE.RGBAFormat,
  );
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function rippleData(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const rng = new SeededRandom(41);
  const waves = Array.from({ length: 10 }, () => ({
    kx: rng.int(-6, 6),
    ky: rng.int(1, 7),
    amp: rng.range(0.2, 1),
    phase: rng.range(0, Math.PI * 2),
  }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const a = ((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.phase;
        const d = Math.cos(a) * w.amp;
        dx += d * w.kx * 0.08;
        dy += d * w.ky * 0.08;
      }
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const k = (y * size + x) * 4;
      data[k] = (n.x * 0.5 + 0.5) * 255;
      data[k + 1] = (n.y * 0.5 + 0.5) * 255;
      data[k + 2] = (n.z * 0.5 + 0.5) * 255;
      data[k + 3] = 255;
    }
  }
  return data;
}

/** Soft round shadow used under riders, trees and buildings (fake ambient occlusion). */
export function softShadow(): THREE.CanvasTexture {
  const c = canvas('shadow', 128, 1, (ctx, size) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.75)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Banner texture for arches: checkered flag or polka dots. */
export function bannerTexture(a: string, b: string, polka = false): THREE.CanvasTexture {
  const c = memo(`banner:${a}:${b}:${polka}`, () => drawBanner(a, b, polka));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function drawBanner(a: string, b: string, polka: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = b;
  for (let x = 0; x < 256; x += 16) {
    for (let y = 0; y < 64; y += 16) {
      if (polka) {
        ctx.beginPath();
        ctx.arc(x + 8, y + 8, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if ((x + y) % 32 === 0) ctx.fillRect(x, y, 16, 16);
    }
  }
  return c;
}
