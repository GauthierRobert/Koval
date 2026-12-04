import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SceneryKind } from '../maps/map-types';

/**
 * Low-poly prop geometry with baked vertex colours. Every scenery kind becomes one merged
 * BufferGeometry so it can be drawn with a single InstancedMesh (one draw call per kind).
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

export function part(
  geo: THREE.BufferGeometry,
  color: number,
  p: Placement = {},
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)),
    new THREE.Vector3(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1),
  );
  g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 6) =>
  new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const ball = (r: number, w = 6, h = 4) => new THREE.SphereGeometry(r, w, h);
const ico = (r: number) => new THREE.IcosahedronGeometry(r, 0);

export const PALETTE = {
  trunk: 0x6b4423,
  pine: 0x2e6b3a,
  pineDark: 0x24563a,
  leaf: 0x4f9a3a,
  leafLight: 0x72b04c,
  roofRed: 0xa33b2b,
  roofGrey: 0x5b5b66,
  wood: 0x8b5a2b,
  white: 0xf5f5f0,
  stone: 0x9e9688,
  black: 0x222222,
  hay: 0xd9b44a,
};

function pine(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.18, 0.25, 1.6), PALETTE.trunk, { y: 0.8 }),
    part(cone(1.6, 3), PALETTE.pineDark, { y: 2.6 }),
    part(cone(1.25, 2.6), PALETTE.pine, { y: 3.9 }),
    part(cone(0.85, 2.0), PALETTE.pine, { y: 5.1 }),
  ]);
}

function oak(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.25, 0.35, 2.4), PALETTE.trunk, { y: 1.2 }),
    part(ico(2.0), PALETTE.leaf, { y: 3.6, sy: 0.85 }),
    part(ico(1.4), PALETTE.leafLight, { x: 1.1, y: 3.2, z: 0.4 }),
    part(ico(1.3), PALETTE.leaf, { x: -1, y: 3.4, z: -0.5 }),
  ]);
}

function poplar(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.15, 0.2, 1.5), PALETTE.trunk, { y: 0.75 }),
    part(ball(1, 7, 6), PALETTE.leafLight, { y: 4.5, sx: 0.9, sy: 3.4, sz: 0.9 }),
  ]);
}

function palm(): THREE.BufferGeometry {
  const parts = [part(cyl(0.16, 0.26, 6, 5), 0x9c7a4a, { y: 3, rz: 0.08 })];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(
      part(box(0.5, 0.06, 2.6), 0x3f8f3a, {
        x: Math.cos(a) * 1.1 + 0.25,
        y: 5.8,
        z: Math.sin(a) * 1.1,
        ry: -a,
        rz: -0.35,
      }),
    );
  }
  return merge(parts);
}

function cypress(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.12, 0.15, 0.8), PALETTE.trunk, { y: 0.4 }),
    part(cone(0.7, 5.5, 7), 0x2f5d36, { y: 3.4 }),
  ]);
}

function bush(): THREE.BufferGeometry {
  return merge([
    part(ico(0.8), 0x5e8a3a, { y: 0.5, sy: 0.7 }),
    part(ico(0.6), 0x7a9a46, { x: 0.6, y: 0.4, sy: 0.7 }),
  ]);
}

function rock(): THREE.BufferGeometry {
  return merge([
    part(new THREE.DodecahedronGeometry(1, 0), 0x8c857a, { y: 0.4, sy: 0.7, ry: 0.4 }),
    part(new THREE.DodecahedronGeometry(0.6, 0), 0x9a9387, { x: 0.8, y: 0.25, sy: 0.6 }),
  ]);
}

function tulips(color: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [part(box(14, 0.15, 6), 0x3d7a2a, { y: 0.07 })];
  for (let row = 0; row < 5; row++) {
    parts.push(part(box(13.5, 0.35, 0.7), color, { y: 0.35, z: -2.4 + row * 1.2 }));
  }
  return merge(parts);
}

function house(wall: number): THREE.BufferGeometry {
  const roof = new THREE.CylinderGeometry(0.01, 3.4, 2.2, 4, 1);
  return merge([
    part(box(5, 3.2, 4.4), wall, { y: 1.6 }),
    part(roof, PALETTE.roofRed, { y: 4.3, ry: Math.PI / 4, sz: 0.9 }),
    part(box(1, 1.8, 0.1), PALETTE.wood, { y: 0.9, z: -2.22 }),
    part(box(0.9, 0.8, 0.1), 0x9fd0ff, { x: 1.5, y: 2, z: -2.22 }),
    part(box(0.9, 0.8, 0.1), 0x9fd0ff, { x: -1.5, y: 2, z: -2.22 }),
    part(box(0.5, 1.6, 0.5), 0x7a3b2b, { x: 1.3, y: 4.6 }),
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
    part(cyl(1.5, 1.5, 9, 10), 0xc9c9c9, { x: 7, y: 4.5 }),
    part(new THREE.SphereGeometry(1.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x9a9a9a, {
      x: 7,
      y: 9,
    }),
  ]);
}

export function cowGeometry(): THREE.BufferGeometry {
  return merge([
    part(box(0.9, 0.8, 1.8), PALETTE.white, { y: 1.0 }),
    part(box(0.92, 0.5, 0.6), PALETTE.black, { y: 1.15, z: 0.3 }),
    part(box(0.5, 0.5, 0.6), PALETTE.white, { y: 1.3, z: -1.1 }),
    part(box(0.52, 0.25, 0.3), 0xf2a6a6, { y: 1.12, z: -1.35 }),
    part(cone(0.06, 0.25, 4), 0xeeeeee, { x: 0.2, y: 1.65, z: -1.05 }),
    part(cone(0.06, 0.25, 4), 0xeeeeee, { x: -0.2, y: 1.65, z: -1.05 }),
    ...[-0.3, 0.3].flatMap((x) =>
      [-0.6, 0.6].map((z) => part(box(0.18, 0.6, 0.18), PALETTE.white, { x, y: 0.3, z })),
    ),
    part(box(0.06, 0.06, 0.4), PALETTE.black, { y: 1.2, z: 1.05, rx: -0.8 }),
    part(ball(0.12, 6, 4), 0xffcc33, { y: 0.95, z: -1.0 }),
  ]);
}

export function sheepGeometry(): THREE.BufferGeometry {
  return merge([
    part(ico(0.55), 0xf4f1e8, { y: 0.75, sz: 1.35 }),
    part(box(0.3, 0.35, 0.4), 0x2b2b2b, { y: 0.85, z: -0.7 }),
    ...[-0.2, 0.2].flatMap((x) =>
      [-0.35, 0.35].map((z) => part(box(0.1, 0.45, 0.1), 0x2b2b2b, { x, y: 0.22, z })),
    ),
  ]);
}

function haybale(): THREE.BufferGeometry {
  return merge([part(cyl(0.75, 0.75, 1.2, 10), PALETTE.hay, { y: 0.75, rz: Math.PI / 2 })]);
}

function umbrella(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.04, 0.04, 2.2), PALETTE.white, { y: 1.1 }),
    part(cone(1.4, 0.6, 8), 0xff6f61, { y: 2.3 }),
    part(box(0.7, 0.1, 1.8), 0x2f9fd8, { x: 1, y: 0.05 }),
  ]);
}

function fence(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++)
    parts.push(part(box(0.12, 1.1, 0.12), PALETTE.wood, { z: -4 + i * 2, y: 0.55 }));
  parts.push(part(box(0.06, 0.1, 8.2), PALETTE.wood, { y: 0.85 }));
  parts.push(part(box(0.06, 0.1, 8.2), PALETTE.wood, { y: 0.45 }));
  return merge(parts);
}

/** Geometry variants per scenery kind (placement picks one at random). */
export function sceneryVariants(kind: SceneryKind): THREE.BufferGeometry[] {
  switch (kind) {
    case 'pine':
      return [pine()];
    case 'oak':
      return [oak()];
    case 'poplar':
      return [poplar()];
    case 'palm':
      return [palm()];
    case 'cypress':
      return [cypress()];
    case 'bush':
      return [bush()];
    case 'rock':
      return [rock()];
    case 'tulips':
      return [0xe53935, 0xfdd835, 0xec407a, 0xffffff, 0xff7043].map(tulips);
    case 'house':
      return [0xfff3d6, 0xf9d9a8, 0xd8ecf6, 0xf6d6de].map(house);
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
  }
}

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
  chalet: 4,
  villa: 5,
  farm: 9,
  cow: 1.5,
  sheep: 1,
  haybale: 1,
  umbrella: 1.5,
  fence: 0.5,
};
