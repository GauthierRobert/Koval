import * as THREE from 'three';
import { LandmarkKind } from '../maps/map-types';
import { merge, PALETTE, part } from './prop-geometry';

/** One-off hero objects placed along each route. Some animate (blades, beams, boats). */

export interface LandmarkObject {
  root: THREE.Object3D;
  animate?: (dt: number, time: number) => void;
}

const vertexMat = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

function mesh(geo: THREE.BufferGeometry): THREE.Mesh {
  return new THREE.Mesh(geo, vertexMat());
}

function windmill(): LandmarkObject {
  const root = new THREE.Group();
  root.add(
    mesh(
      merge([
        part(new THREE.CylinderGeometry(2.2, 3.6, 12, 8), 0x7a4b2a, { y: 6 }),
        part(new THREE.CylinderGeometry(3.8, 3.8, 0.4, 8), 0x5a3a22, { y: 5 }),
        part(new THREE.ConeGeometry(2.6, 3, 8), 0x3f2a1a, { y: 13.5 }),
        part(new THREE.BoxGeometry(1.4, 2.2, 0.2), 0x2a5a8a, { y: 1.1, z: -3.4 }),
      ]),
    ),
  );
  const blades = new THREE.Group();
  blades.position.set(0, 12, -2.6);
  const bladeGeo = merge(
    [0, 1, 2, 3].flatMap((i) => {
      const a = (i * Math.PI) / 2;
      return [
        part(new THREE.BoxGeometry(0.3, 8, 0.2), 0x5a3a22, {
          x: Math.sin(a) * 4,
          y: Math.cos(a) * 4,
          rz: -a,
        }),
        part(new THREE.BoxGeometry(1.6, 6.5, 0.08), PALETTE.white, {
          x: Math.sin(a) * 4.3 + Math.cos(a) * 0.9,
          y: Math.cos(a) * 4.3 - Math.sin(a) * 0.9,
          rz: -a,
        }),
      ];
    }),
  );
  blades.add(mesh(bladeGeo));
  root.add(blades);
  return { root, animate: (dt) => (blades.rotation.z += dt * 0.6) };
}

function lighthouse(): LandmarkObject {
  const root = new THREE.Group();
  const parts = [part(new THREE.CylinderGeometry(4, 5, 2, 10), PALETTE.stone, { y: 1 })];
  for (let i = 0; i < 6; i++) {
    parts.push(
      part(
        new THREE.CylinderGeometry(2.4 - i * 0.15, 2.55 - i * 0.15, 3, 10),
        i % 2 ? 0xd32f2f : PALETTE.white,
        {
          y: 3.5 + i * 3,
        },
      ),
    );
  }
  parts.push(part(new THREE.CylinderGeometry(1.6, 1.6, 2, 10), 0xfff59d, { y: 21.5 }));
  parts.push(part(new THREE.ConeGeometry(2, 2, 10), 0x37474f, { y: 23.5 }));
  root.add(mesh(merge(parts)));
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(3, 40, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfff8c4,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 20;
  const pivot = new THREE.Group();
  pivot.position.y = 21.5;
  pivot.add(beam);
  root.add(pivot);
  return { root, animate: (dt) => (pivot.rotation.y += dt * 0.8) };
}

function church(): LandmarkObject {
  const roof = new THREE.CylinderGeometry(0.01, 4.6, 3, 4, 1);
  return {
    root: mesh(
      merge([
        part(new THREE.BoxGeometry(7, 6, 14), 0xe8e0cc, { y: 3 }),
        part(roof, PALETTE.roofGrey, { y: 7.5, ry: Math.PI / 4, sx: 1.05, sz: 2.1 }),
        part(new THREE.BoxGeometry(4, 14, 4), 0xddd3bb, { y: 7, z: -8 }),
        part(new THREE.ConeGeometry(3, 9, 4), PALETTE.roofGrey, {
          y: 18.5,
          z: -8,
          ry: Math.PI / 4,
        }),
        part(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 12), 0xfaf3d0, {
          y: 11.5,
          z: -10.05,
          rx: Math.PI / 2,
        }),
        part(new THREE.BoxGeometry(0.15, 1.6, 0.15), 0xc9a227, { y: 23.8, z: -8 }),
        part(new THREE.BoxGeometry(0.9, 0.15, 0.15), 0xc9a227, { y: 24.1, z: -8 }),
      ]),
    ),
  };
}

function castle(): LandmarkObject {
  const parts = [part(new THREE.BoxGeometry(22, 9, 16), PALETTE.stone, { y: 4.5 })];
  for (const [x, z] of [
    [-11, -8],
    [11, -8],
    [-11, 8],
    [11, 8],
  ]) {
    parts.push(part(new THREE.CylinderGeometry(2.6, 2.8, 15, 8), 0xa39a8a, { x, z, y: 7.5 }));
    parts.push(part(new THREE.ConeGeometry(3.2, 5, 8), 0x3e4a6a, { x, z, y: 17.5 }));
  }
  parts.push(part(new THREE.BoxGeometry(4, 6, 0.3), 0x4a3020, { y: 3, z: -8.1 }));
  parts.push(part(new THREE.BoxGeometry(0.1, 3, 2), 0xd32f2f, { x: 11, y: 21, z: -8 }));
  return { root: mesh(merge(parts)) };
}

function peak(): LandmarkObject {
  return {
    root: mesh(
      merge([
        part(new THREE.ConeGeometry(900, 1400, 7), 0x7d756b, { y: 700 }),
        part(new THREE.ConeGeometry(370, 576, 7), 0xf7fbff, { y: 1112 }),
        part(new THREE.ConeGeometry(600, 800, 6), 0x6f685f, { x: 700, y: 400, ry: 0.5 }),
        part(new THREE.ConeGeometry(190, 255, 6), 0xf7fbff, { x: 700, y: 672, ry: 0.5 }),
      ]),
    ),
  };
}

function skiLift(): LandmarkObject {
  const root = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    parts.push(
      part(new THREE.BoxGeometry(0.6, 14 + i * 6, 0.6), 0x9e9e9e, {
        z: -i * 60,
        y: 7 + i * 6 + i * 20,
      }),
    );
    parts.push(
      part(new THREE.BoxGeometry(5, 0.4, 0.4), 0x9e9e9e, { z: -i * 60, y: 14 + i * 12 + i * 20 }),
    );
  }
  root.add(mesh(merge(parts)));
  const chairs = new THREE.Group();
  const chairGeo = merge([
    part(new THREE.BoxGeometry(0.1, 3, 0.1), 0x555555, { y: -1.5 }),
    part(new THREE.BoxGeometry(1.6, 0.2, 0.8), 0xe53935, { y: -3 }),
    part(new THREE.BoxGeometry(1.6, 1, 0.15), 0xe53935, { y: -2.5, z: 0.4 }),
  ]);
  const chairMat = vertexMat();
  for (let i = 0; i < 8; i++) chairs.add(new THREE.Mesh(chairGeo, chairMat));
  root.add(chairs);
  return {
    root,
    animate: (_dt, time) => {
      chairs.children.forEach((chair, i) => {
        const t = (time * 0.02 + i / 8) % 1;
        chair.position.set(2.3, 14 + t * 116, -t * 180);
      });
    },
  };
}

function boat(): LandmarkObject {
  const root = mesh(
    merge([
      part(new THREE.BoxGeometry(3, 1.4, 9), PALETTE.white, { y: 0.4 }),
      part(new THREE.ConeGeometry(1.5, 3, 4), PALETTE.white, {
        y: 0.4,
        z: -5.8,
        rx: -Math.PI / 2,
        ry: Math.PI / 4,
        sx: 1.4,
      }),
      part(new THREE.BoxGeometry(0.2, 10, 0.2), PALETTE.wood, { y: 6 }),
      part(new THREE.BoxGeometry(0.08, 8, 4.5), 0xf5f0e0, { y: 6.5, z: 2.3 }),
      part(new THREE.BoxGeometry(3.05, 0.3, 9.05), 0x1565c0, { y: 0.9 }),
    ]),
  );
  const baseY = { value: 0 };
  return {
    root,
    animate: (_dt, time) => {
      if (!baseY.value) baseY.value = root.position.y || 0.001;
      root.position.y = baseY.value + Math.sin(time * 1.3) * 0.15;
      root.rotation.z = Math.sin(time * 0.9) * 0.05;
    },
  };
}

function bakery(): LandmarkObject {
  const roof = new THREE.CylinderGeometry(0.01, 4, 2.2, 4, 1);
  const parts = [
    part(new THREE.BoxGeometry(6, 3.6, 5), 0xfff0d6, { y: 1.8 }),
    part(roof, 0x8d4b2a, { y: 4.7, ry: Math.PI / 4, sz: 0.9 }),
    part(new THREE.BoxGeometry(3, 1.6, 0.1), 0x9fd0ff, { y: 1.6, z: -2.55 }),
    // A giant croissant on the roof, obviously.
    part(new THREE.TorusGeometry(1.1, 0.45, 6, 10, Math.PI * 1.3), 0xd99a3a, {
      y: 6.6,
      z: -0.3,
      rz: Math.PI * 0.85,
    }),
  ];
  for (let i = 0; i < 6; i++) {
    parts.push(
      part(new THREE.BoxGeometry(1, 0.15, 1.2), i % 2 ? 0xe53935 : PALETTE.white, {
        x: -2.5 + i,
        y: 3,
        z: -3,
      }),
    );
  }
  return { root: mesh(merge(parts)) };
}

export function buildLandmark(kind: LandmarkKind): LandmarkObject {
  switch (kind) {
    case 'windmill':
      return windmill();
    case 'lighthouse':
      return lighthouse();
    case 'church':
      return church();
    case 'castle':
      return castle();
    case 'peak':
      return peak();
    case 'skiLift':
      return skiLift();
    case 'boat':
      return boat();
    case 'bakery':
      return bakery();
  }
}
