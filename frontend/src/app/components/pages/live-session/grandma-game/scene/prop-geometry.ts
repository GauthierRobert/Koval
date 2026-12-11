import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { valueNoise2D } from '../engine/seeded-random';
import { SceneryKind } from '../maps/map-types';
import { CanopyBlob, leafCards } from './leaf-cards';

/**
 * Prop geometry with baked vertex colours. Every scenery kind becomes one merged
 * BufferGeometry so it can be drawn with a single InstancedMesh (one draw call per kind).
 * Man-made parts are faceted; vegetation is smooth, noise-displaced and carries baked
 * ambient occlusion (darker underneath and inside the canopy).
 * Origin at ground level, +Y up, front facing -Z.
 */

interface Placement {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

function placementMatrix(p: Placement): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)),
    new THREE.Vector3(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1),
  );
}

function paint(g: THREE.BufferGeometry, color: number, shade?: (y: number, i: number) => number) {
  const c = new THREE.Color(color);
  const position = g.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const k = shade ? shade(position.getY(i), i) : 1;
    colors.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** A faceted, single-colour part (buildings, fences, animals). */
export function part(
  geo: THREE.BufferGeometry,
  color: number,
  p: Placement = {},
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.applyMatrix4(placementMatrix(p));
  g.computeVertexNormals();
  paint(g, color);
  return g;
}

const blobNoise = valueNoise2D(4242);

/**
 * A smooth organic part: vertices are pushed in/out by noise, normals stay smooth, and the
 * colour darkens towards the bottom (ambient occlusion) with a little per-vertex variation.
 */
export function organic(
  geo: THREE.BufferGeometry,
  color: number,
  p: Placement = {},
  opts: { jitter?: number; ao?: number; seed?: number; droop?: number } = {},
): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const indexed = mergeVertices(geo, 1e-4);
  geo.dispose();
  const pos = indexed.getAttribute('position');
  const jitter = opts.jitter ?? 0.18;
  const seed = opts.seed ?? 0;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      blobNoise(v.x * 2.1 + seed, v.z * 2.1 + v.y * 1.7) * 0.7 +
      blobNoise(v.y * 5 + seed, v.x * 5 - v.z * 3) * 0.3;
    const len = v.length();
    if (len > 1e-5) v.multiplyScalar(1 + n * jitter);
    if (opts.droop) v.y -= opts.droop * (v.x * v.x + v.z * v.z);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  indexed.computeVertexNormals();
  indexed.applyMatrix4(placementMatrix(p));
  indexed.computeBoundingBox();
  const minY = indexed.boundingBox!.min.y;
  const maxY = indexed.boundingBox!.max.y;
  const ao = opts.ao ?? 0.45;
  paint(indexed, color, (y, i) => {
    const t = (y - minY) / Math.max(1e-5, maxY - minY);
    return 1 - ao + ao * Math.pow(t, 0.8) + blobNoise(i * 0.37 + seed, 3.1) * 0.08;
  });
  const flat = indexed.toNonIndexed();
  indexed.dispose();
  return flat;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Faceted PBR material for vertex-coloured props and landmarks. */
export function solidMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.8,
  });
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 8) =>
  new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const ball = (r: number, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
const ico = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);

export const PALETTE = {
  trunk: 0x5a3c22,
  bark: 0x6e5038,
  pine: 0x2c5a30,
  pineDark: 0x1f4428,
  leaf: 0x4c8a34,
  leafLight: 0x6ea345,
  roofRed: 0xa33b2b,
  roofGrey: 0x5b5b66,
  wood: 0x8b5a2b,
  white: 0xf5f5f0,
  stone: 0x9e9688,
  black: 0x222222,
  hay: 0xd9b44a,
};

export interface PropVariant {
  solid: THREE.BufferGeometry;
  /** Alpha-tested leaf cards drawn with the leaf material. */
  leaves?: THREE.BufferGeometry;
}

function pine(seed: number): PropVariant {
  const tiers = 6;
  const parts = [
    organic(cyl(0.14, 0.26, 2.2, 7), PALETTE.bark, { y: 1.1 }, { jitter: 0.05, ao: 0.3 }),
  ];
  const blobs: CanopyBlob[] = [];
  for (let t = 0; t < tiers; t++) {
    const k = 1 - t / tiers;
    const r = 0.55 + 1.55 * k;
    parts.push(
      organic(
        cone(r * 0.92, 1.9, 11),
        t % 2 ? PALETTE.pine : PALETTE.pineDark,
        { y: 2.1 + t * 0.95, ry: t * 0.7 },
        { jitter: 0.22, ao: 0.6, seed: seed + t, droop: 0.12 },
      ),
    );
    blobs.push({ x: 0, y: 1.75 + t * 0.95, z: 0, r, sy: 0.35 });
  }
  return { solid: merge(parts), leaves: leafCards(blobs, 0x3b6b37, 30, 1.0, seed) };
}

function oak(seed: number): PropVariant {
  const parts = [
    organic(cyl(0.22, 0.4, 2.8, 8), PALETTE.bark, { y: 1.4 }, { jitter: 0.06, ao: 0.35 }),
    organic(
      cyl(0.08, 0.16, 1.8, 6),
      PALETTE.bark,
      { x: 0.6, y: 2.9, rz: -0.7 },
      { jitter: 0.05, ao: 0.2 },
    ),
    organic(
      cyl(0.08, 0.16, 1.6, 6),
      PALETTE.bark,
      { x: -0.5, y: 2.9, z: 0.3, rz: 0.7 },
      { jitter: 0.05, ao: 0.2 },
    ),
  ];
  const blobs: CanopyBlob[] = [
    { x: 0, y: 4.4, z: 0, r: 2.2, sy: 0.82 },
    { x: 1.4, y: 3.8, z: 0.4, r: 1.6, sy: 0.82 },
    { x: -1.3, y: 3.9, z: -0.5, r: 1.6, sy: 0.82 },
    { x: 0.3, y: 3.6, z: 1.3, r: 1.5, sy: 0.82 },
    { x: -0.4, y: 3.7, z: -1.3, r: 1.4, sy: 0.82 },
    { x: 0.5, y: 5.4, z: -0.3, r: 1.3, sy: 0.82 },
  ];
  blobs.forEach((b, i) =>
    parts.push(
      organic(
        ico(b.r * 0.6, 1),
        0x3e7029,
        { x: b.x, y: b.y, z: b.z, sy: 0.82 },
        { jitter: 0.24, ao: 0.6, seed: seed + i * 3 },
      ),
    ),
  );
  return { solid: merge(parts), leaves: leafCards(blobs, 0x5e9c3e, 80, 1.5, seed) };
}

function poplar(seed: number): PropVariant {
  const blobs: CanopyBlob[] = [0, 1, 2, 3].map((i) => ({
    x: 0,
    y: 2.6 + i * 1.35,
    z: 0,
    r: 1.05 - Math.abs(i - 1.3) * 0.15,
    sy: 0.9,
  }));
  return {
    solid: merge([
      organic(cyl(0.12, 0.2, 2, 7), PALETTE.bark, { y: 1 }, { jitter: 0.05 }),
      organic(
        ball(0.6, 10, 8),
        0x46762f,
        { y: 4.6, sx: 0.95, sy: 3.4, sz: 0.95 },
        { jitter: 0.2, ao: 0.6, seed },
      ),
    ]),
    leaves: leafCards(blobs, 0x6aa045, 70, 1.1, seed),
  };
}

function palm(seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Curved, ringed trunk.
  for (let i = 0; i < 6; i++) {
    parts.push(
      organic(
        cyl(0.17 - i * 0.008, 0.2 - i * 0.008, 1.05, 8),
        i % 2 ? 0x9c7a4a : 0x8a6a40,
        { x: i * i * 0.012, y: 0.5 + i, rz: -i * 0.025 },
        { jitter: 0.04, ao: 0.15 },
      ),
    );
  }
  const crown = { x: 0.45, y: 6.1 };
  for (let f = 0; f < 9; f++) {
    const a = (f / 9) * Math.PI * 2 + seed;
    const frond = new THREE.PlaneGeometry(0.55, 3, 1, 6);
    frond.translate(0, 1.5, 0);
    frond.rotateX(-Math.PI / 2);
    const pos = frond.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const z = -pos.getZ(i);
      const w = Math.sin((z / 3) * Math.PI) * 1.2 + 0.2;
      pos.setX(i, pos.getX(i) * w);
      pos.setY(i, -0.12 * z * z + 0.35 * z - Math.abs(pos.getX(i)) * 0.4);
    }
    parts.push(
      organic(frond, f % 2 ? 0x3f8f3a : 0x4e9c42, { ...crown, ry: a }, { jitter: 0, ao: 0.35 }),
    );
  }
  return merge(parts);
}

function cypress(seed: number): PropVariant {
  const blobs: CanopyBlob[] = [0, 1, 2, 3, 4].map((i) => ({
    x: 0,
    y: 1.3 + i * 1.05,
    z: 0,
    r: 0.8 - Math.abs(i - 1.5) * 0.1,
    sy: 0.9,
  }));
  return {
    solid: merge([
      organic(cyl(0.1, 0.14, 0.8, 6), PALETTE.bark, { y: 0.4 }, { jitter: 0.05 }),
      organic(
        ball(0.65, 10, 10),
        0x24492b,
        { y: 3.4, sx: 0.85, sy: 3.1, sz: 0.85 },
        { jitter: 0.16, ao: 0.6, seed },
      ),
    ]),
    leaves: leafCards(blobs, 0x3a6a3c, 60, 0.9, seed),
  };
}

function bush(seed: number): PropVariant {
  const blobs: CanopyBlob[] = [
    { x: 0, y: 0.55, z: 0, r: 0.85, sy: 0.75 },
    { x: 0.65, y: 0.45, z: 0, r: 0.65, sy: 0.7 },
    { x: -0.5, y: 0.4, z: 0.4, r: 0.55, sy: 0.7 },
  ];
  return {
    solid: merge(
      blobs.map((b, i) =>
        organic(
          ico(b.r * 0.62, 1),
          0x3f6a28,
          { x: b.x, y: b.y, z: b.z, sy: b.sy },
          { jitter: 0.25, ao: 0.55, seed: seed + i * 2 },
        ),
      ),
    ),
    leaves: leafCards(blobs, 0x6a9440, 45, 0.75, seed),
  };
}

function rock(seed: number): THREE.BufferGeometry {
  return merge([
    organic(
      new THREE.DodecahedronGeometry(1, 1),
      0x8c857a,
      { y: 0.35, sy: 0.65, ry: 0.4 },
      { jitter: 0.3, ao: 0.4, seed },
    ),
    organic(
      new THREE.DodecahedronGeometry(0.6, 1),
      0x9a9387,
      { x: 0.9, y: 0.2, sy: 0.6 },
      { jitter: 0.3, ao: 0.4, seed: seed + 9 },
    ),
  ]);
}

function tulips(color: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [part(box(14, 0.12, 6), 0x3d7a2a, { y: 0.06 })];
  for (let row = 0; row < 6; row++) {
    parts.push(
      organic(
        box(13.6, 0.3, 0.55),
        0x3f7f2c,
        { y: 0.2, z: -2.5 + row * 1.0 },
        { jitter: 0, ao: 0.4 },
      ),
    );
    parts.push(
      organic(
        new THREE.BoxGeometry(13.4, 0.2, 0.45, 24, 1, 1),
        color,
        { y: 0.45, z: -2.5 + row * 1.0 },
        { jitter: 0.25, ao: 0.25, seed: row },
      ),
    );
  }
  return merge(parts);
}

function house(wall: number): THREE.BufferGeometry {
  const roof = new THREE.CylinderGeometry(0.01, 3.4, 2.2, 4, 1);
  return merge([
    part(box(5, 3.2, 4.4), wall, { y: 1.6 }),
    part(roof, PALETTE.roofRed, { y: 4.3, ry: Math.PI / 4, sz: 0.9 }),
    part(box(1, 1.8, 0.1), PALETTE.wood, { y: 0.9, z: -2.22 }),
    part(box(0.9, 0.8, 0.1), 0x6f8fa8, { x: 1.5, y: 2, z: -2.22 }),
    part(box(0.9, 0.8, 0.1), 0x6f8fa8, { x: -1.5, y: 2, z: -2.22 }),
    part(box(1.1, 0.12, 0.2), PALETTE.white, { x: 1.5, y: 1.55, z: -2.25 }),
    part(box(1.1, 0.12, 0.2), PALETTE.white, { x: -1.5, y: 1.55, z: -2.25 }),
    part(box(0.5, 1.6, 0.5), 0x7a3b2b, { x: 1.3, y: 4.6 }),
    part(box(5.2, 0.25, 4.6), 0x8e8579, { y: 0.12 }),
  ]);
}

function chalet(): THREE.BufferGeometry {
  const roof = new THREE.CylinderGeometry(0.01, 4.6, 2.2, 4, 1);
  return merge([
    part(box(6, 1.6, 5), PALETTE.white, { y: 0.8 }),
    part(box(6, 2, 5), 0x8b5a2b, { y: 2.6 }),
    part(roof, 0x5a3a22, { y: 4.7, ry: Math.PI / 4, sx: 1.1, sz: 0.85 }),
    part(box(6.4, 0.15, 1), 0x6b4423, { y: 2.1, z: -2.9 }),
    part(box(0.8, 0.5, 0.2), 0xe05050, { x: -1.6, y: 2.4, z: -2.55 }),
    part(box(0.8, 0.5, 0.2), 0xe05050, { x: 1.6, y: 2.4, z: -2.55 }),
  ]);
}

function villa(): THREE.BufferGeometry {
  return merge([
    part(box(7, 3.4, 6), 0xf2d7b0, { y: 1.7 }),
    part(box(7.6, 0.4, 6.6), 0xc4623a, { y: 3.6 }),
    part(box(3.5, 2.6, 3.5), 0xf7e3c4, { x: 1.6, y: 5.1 }),
    part(box(3.9, 0.35, 3.9), 0xc4623a, { x: 1.6, y: 6.5 }),
    part(box(1, 1.4, 0.1), 0x3a7fbf, { x: -2, y: 2, z: -3.02 }),
    part(box(1, 1.4, 0.1), 0x3a7fbf, { x: 0.5, y: 2, z: -3.02 }),
  ]);
}

function farm(): THREE.BufferGeometry {
  const barnRoof = new THREE.CylinderGeometry(0.01, 6, 3, 4, 1);
  return merge([
    part(box(9, 4, 7), 0xb03a2e, { y: 2 }),
    part(barnRoof, PALETTE.roofGrey, { y: 5.5, ry: Math.PI / 4, sz: 0.85 }),
    part(box(3, 3, 0.1), PALETTE.white, { y: 1.5, z: -3.52 }),
    part(cyl(1.5, 1.5, 9, 14), 0xc9c9c9, { x: 7, y: 4.5 }),
    part(new THREE.SphereGeometry(1.5, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x9a9a9a, {
      x: 7,
      y: 9,
    }),
  ]);
}

export function cowGeometry(): THREE.BufferGeometry {
  return merge([
    organic(
      new THREE.CapsuleGeometry(0.45, 1.0, 4, 10),
      PALETTE.white,
      { y: 1.0, rx: Math.PI / 2 },
      { jitter: 0.04, ao: 0.35 },
    ),
    organic(
      ball(0.42, 10, 8),
      PALETTE.black,
      { x: 0.12, y: 1.2, z: 0.3, sx: 1.12, sy: 0.9 },
      { jitter: 0.1, ao: 0.2 },
    ),
    organic(
      ball(0.26, 10, 8),
      PALETTE.white,
      { y: 1.32, z: -1.0, sz: 1.4 },
      { jitter: 0.05, ao: 0.25 },
    ),
    organic(ball(0.18, 8, 6), 0xf2a6a6, { y: 1.18, z: -1.32, sx: 1.2 }, { jitter: 0, ao: 0.1 }),
    part(cone(0.05, 0.22, 5), 0xeeeeee, { x: 0.18, y: 1.6, z: -0.95 }),
    part(cone(0.05, 0.22, 5), 0xeeeeee, { x: -0.18, y: 1.6, z: -0.95 }),
    ...[-0.25, 0.25].flatMap((x) =>
      [-0.55, 0.55].map((z) => part(cyl(0.08, 0.07, 0.7, 6), PALETTE.white, { x, y: 0.35, z })),
    ),
    part(box(0.05, 0.05, 0.5), PALETTE.black, { y: 1.1, z: 1.1, rx: -0.8 }),
    part(ball(0.11, 8, 6), 0xffcc33, { y: 0.95, z: -0.95 }),
  ]);
}

export function sheepGeometry(): THREE.BufferGeometry {
  return merge([
    organic(ico(0.55, 2), 0xf1ede2, { y: 0.78, sz: 1.35 }, { jitter: 0.22, ao: 0.4 }),
    organic(ball(0.18, 8, 6), 0x2b2b2b, { y: 0.92, z: -0.72, sz: 1.3 }, { jitter: 0.05, ao: 0.2 }),
    ...[-0.2, 0.2].flatMap((x) =>
      [-0.35, 0.35].map((z) => part(cyl(0.05, 0.05, 0.5, 5), 0x2b2b2b, { x, y: 0.25, z })),
    ),
  ]);
}

function haybale(): THREE.BufferGeometry {
  return merge([
    organic(
      cyl(0.75, 0.75, 1.2, 16),
      PALETTE.hay,
      { y: 0.75, rz: Math.PI / 2 },
      { jitter: 0.04, ao: 0.4 },
    ),
  ]);
}

function umbrella(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.04, 0.04, 2.2), PALETTE.white, { y: 1.1 }),
    part(cone(1.4, 0.6, 10), 0xff6f61, { y: 2.3 }),
    part(box(0.7, 0.1, 1.8), 0x2f9fd8, { x: 1, y: 0.05 }),
  ]);
}

/** Saguaro: a ribbed trunk and two raised arms. */
function cactus(seed: number): THREE.BufferGeometry {
  const green = 0x4f7f3c;
  const limb = (h: number, r: number, p: Placement, s: number) =>
    organic(new THREE.CapsuleGeometry(r, h, 3, 8), green, p, { jitter: 0.06, ao: 0.35, seed: s });
  const tall = 3.2 + (seed % 3) * 0.5;
  return merge([
    limb(tall, 0.32, { y: tall / 2 + 0.3 }, seed),
    limb(0.7, 0.2, { x: 0.55, y: tall * 0.5, rz: Math.PI / 2 }, seed + 1),
    limb(1.1, 0.2, { x: 0.95, y: tall * 0.5 + 0.7 }, seed + 2),
    limb(0.6, 0.18, { x: -0.5, y: tall * 0.66, rz: Math.PI / 2 }, seed + 3),
    limb(0.8, 0.18, { x: -0.85, y: tall * 0.66 + 0.55 }, seed + 4),
  ]);
}

/** A vineyard plot: rows of vines on posts, drawn along the road. */
function vines(leaf: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [part(box(14, 0.1, 9), 0x8a6b45, { y: 0.05 })];
  for (let row = 0; row < 6; row++) {
    const z = -3.75 + row * 1.5;
    parts.push(
      organic(
        new THREE.BoxGeometry(13.6, 0.9, 0.5, 20, 2, 1),
        leaf,
        { y: 0.95, z },
        { jitter: 0.3, ao: 0.5, seed: row * 3 },
      ),
    );
    for (const x of [-6.6, 0, 6.6])
      parts.push(part(box(0.08, 1.5, 0.08), PALETTE.wood, { x, y: 0.75, z }));
  }
  return merge(parts);
}

function fence(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++)
    parts.push(part(cyl(0.07, 0.08, 1.1, 6), PALETTE.wood, { z: -4 + i * 2, y: 0.55 }));
  parts.push(part(box(0.05, 0.09, 8.2), PALETTE.wood, { y: 0.85 }));
  parts.push(part(box(0.05, 0.09, 8.2), PALETTE.wood, { y: 0.45 }));
  return merge(parts);
}

/** Geometry variants per scenery kind (placement picks one at random). */
export function sceneryVariants(kind: SceneryKind): PropVariant[] {
  switch (kind) {
    case 'pine':
      return [pine(1), pine(7), pine(13)];
    case 'oak':
      return [oak(1), oak(11), oak(23)];
    case 'poplar':
      return [poplar(1), poplar(5)];
    case 'cypress':
      return [cypress(2), cypress(9)];
    case 'bush':
      return [bush(1), bush(6)];
  }
  return solidVariants(kind).map((solid) => ({ solid }));
}

function solidVariants(kind: SceneryKind): THREE.BufferGeometry[] {
  switch (kind) {
    case 'palm':
      return [palm(0), palm(1.3)];
    case 'rock':
      return [rock(1), rock(4)];
    case 'tulips':
      return [0xe53935, 0xfdd835, 0xec407a, 0xffffff, 0xff7043].map(tulips);
    case 'house':
      return [0xfff3d6, 0xf9d9a8, 0xd8ecf6, 0xf6d6de].map(house);
    case 'cabin':
      return [0xa5352b, 0xc0522f, 0xd9a93a, 0x3f5f7a].map(house);
    case 'cactus':
      return [cactus(0), cactus(4), cactus(8)];
    case 'vines':
      return [0x5f8a34, 0x6f9a3c, 0x86943a].map(vines);
    case 'chalet':
      return [chalet()];
    case 'villa':
      return [villa()];
    case 'farm':
      return [farm()];
    case 'cow':
      return [cowGeometry()];
    case 'sheep':
      return [sheepGeometry()];
    case 'haybale':
      return [haybale()];
    case 'umbrella':
      return [umbrella()];
    case 'fence':
      return [fence()];
    default:
      return [];
  }
}

/** Kinds drawn with the swaying foliage material. */
export const FOLIAGE: ReadonlySet<SceneryKind> = new Set([
  'pine',
  'oak',
  'poplar',
  'palm',
  'cypress',
  'bush',
  'tulips',
  'vines',
]);

/** Rough footprint radius, used to keep props off the road. */
export const FOOTPRINT: Record<SceneryKind, number> = {
  pine: 2,
  oak: 3,
  poplar: 1.5,
  palm: 2,
  cypress: 1,
  bush: 1.5,
  rock: 1.5,
  tulips: 8,
  house: 4,
  cabin: 4,
  cactus: 1,
  vines: 9,
  chalet: 4,
  villa: 5,
  farm: 9,
  cow: 1.5,
  sheep: 1,
  haybale: 1,
  umbrella: 1.5,
  fence: 0.5,
};
