import * as THREE from 'three';
import { SeededRandom } from '../engine/seeded-random';

/**
 * Alpha-tested leaf cards: hundreds of small textured quads scattered over a canopy
 * volume. Their normals point away from the canopy centre, so light wraps round the
 * whole crown like a real tree instead of shading each card as a flat plane.
 */

export interface CanopyBlob {
  x: number;
  y: number;
  z: number;
  r: number;
  sy?: number;
}

let cached: { map: THREE.CanvasTexture; alpha: THREE.CanvasTexture } | undefined;

/**
 * A cluster of leaves (shared by every tree). Colour and coverage live in two opaque
 * canvases so mipmaps never bleed black fringes into the edges.
 */
export function leafTextures(): { map: THREE.CanvasTexture; alpha: THREE.CanvasTexture } {
  if (cached) return cached;
  const size = 256;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  };
  const colorCanvas = make();
  const maskCanvas = make();
  const color = colorCanvas.getContext('2d')!;
  const mask = maskCanvas.getContext('2d')!;
  color.fillStyle = 'rgb(190,215,160)';
  color.fillRect(0, 0, size, size);
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, size, size);
  const rng = new SeededRandom(303);
  for (let i = 0; i < 260; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = Math.sqrt(rng.next()) * size * 0.43;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const len = rng.range(16, 28);
    const rot = rng.range(0, Math.PI * 2);
    const v = Math.round(rng.range(185, 255));
    for (const [ctx, fill] of [
      [color, `rgb(${Math.round(v * 0.84)},${v},${Math.round(v * 0.66)})`],
      [mask, '#fff'],
    ] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 0.5, len * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      if (ctx === color) {
        ctx.strokeStyle = 'rgba(60,80,30,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-len * 0.42, 0);
        ctx.lineTo(len * 0.42, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  cached = { map: tex(colorCanvas, true), alpha: tex(maskCanvas, false) };
  return cached;
}

/** Builds the cards for a set of canopy blobs, tinted with `color` and baked occlusion. */
export function leafCards(
  blobs: CanopyBlob[],
  color: number,
  perBlob: number,
  cardSize: number,
  seed: number,
): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const base = new THREE.Color(color);
  const tint = new THREE.Color();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const dir = new THREE.Vector3();
  const corner = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  blobs.forEach((b) => {
    minY = Math.min(minY, b.y - b.r * (b.sy ?? 1));
    maxY = Math.max(maxY, b.y + b.r * (b.sy ?? 1));
  });
  const corners = [
    [-0.5, -0.5, 0, 0],
    [0.5, -0.5, 1, 0],
    [0.5, 0.5, 1, 1],
    [-0.5, 0.5, 0, 1],
  ];
  for (const b of blobs) {
    for (let i = 0; i < perBlob; i++) {
      dir.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
      if (dir.lengthSq() < 1e-3) continue;
      dir.normalize();
      const depth = rng.range(0.45, 1.05);
      const cx = b.x + dir.x * b.r * depth;
      const cy = b.y + dir.y * b.r * depth * (b.sy ?? 1);
      const cz = b.z + dir.z * b.r * depth;
      const size = cardSize * rng.range(0.7, 1.3);
      e.set(rng.range(0, Math.PI), rng.range(0, Math.PI * 2), rng.range(0, Math.PI));
      q.setFromEuler(e);
      const start = pos.length / 3;
      // Occlusion: darker low in the crown and deep inside it.
      const height = (cy - minY) / Math.max(0.01, maxY - minY);
      const k = (0.55 + 0.45 * Math.pow(height, 0.7)) * (0.6 + 0.4 * depth) * rng.range(0.85, 1.15);
      tint.copy(base).multiplyScalar(k);
      for (const [u, v, tu, tv] of corners) {
        corner.set(u * size, v * size, 0).applyQuaternion(q);
        pos.push(cx + corner.x, cy + corner.y, cz + corner.z);
        nrm.push(dir.x, dir.y * 0.8 + 0.2, dir.z);
        uv.push(tu, tv);
        col.push(tint.r, tint.g, tint.b);
      }
      index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.normalizeNormals();
  return geo;
}
