import * as THREE from 'three';
import { EventKind } from '../engine/race-events';
import { SeededRandom } from '../engine/seeded-random';
import { cowGeometry, merge, part, sheepGeometry } from './prop-geometry';

/**
 * 3D actors for the funny events. Each actor is positioned along the route through
 * `ActorContext.place`, animates every frame and is removed when its event ends.
 */

export interface ActorContext {
  riderDist: number;
  grandmaDist: number;
  /** Event progress 0..1. */
  progress: number;
  time: number;
  dt: number;
  /**
   * Position `obj` `distance` metres along the route, `lateral` m right of the centre line,
   * `lift` m above the ground (terrain off-road; the road surface when `onRoad`).
   */
  place(
    obj: THREE.Object3D,
    distance: number,
    lateral: number,
    lift?: number,
    yawOffset?: number,
    onRoad?: boolean,
  ): void;
}

export interface EventActor {
  root: THREE.Group;
  update(ctx: ActorContext): void;
}

const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const meshOf = (geo: THREE.BufferGeometry) => new THREE.Mesh(geo, mat);

let cachedCow: THREE.BufferGeometry | null = null;
let cachedSheep: THREE.BufferGeometry | null = null;

function goose(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.SphereGeometry(0.35, 6, 4), 0xf5f5f5, { y: 0.55, sz: 1.5 }),
        part(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 5), 0xf5f5f5, {
          y: 0.95,
          z: -0.4,
          rx: 0.3,
        }),
        part(new THREE.SphereGeometry(0.12, 6, 4), 0xf5f5f5, { y: 1.2, z: -0.48 }),
        part(new THREE.ConeGeometry(0.05, 0.22, 4), 0xff9800, {
          y: 1.18,
          z: -0.66,
          rx: -Math.PI / 2,
        }),
        part(new THREE.BoxGeometry(0.06, 0.35, 0.06), 0xff9800, { x: 0.1, y: 0.18 }),
        part(new THREE.BoxGeometry(0.06, 0.35, 0.06), 0xff9800, { x: -0.1, y: 0.18 }),
      ]),
    ),
  );
  [-1, 1].forEach((s) => {
    const wing = meshOf(
      merge([part(new THREE.BoxGeometry(0.7, 0.05, 0.45), 0xe0e0e0, { x: s * 0.35 })]),
    );
    wing.position.set(s * 0.25, 0.7, 0);
    wing.name = 'wing';
    wing.userData['side'] = s;
    g.add(wing);
  });
  return g;
}

function person(rng: SeededRandom): THREE.Group {
  const shirt = rng.pick([0xe53935, 0x1e88e5, 0xfdd835, 0x43a047, 0xffffff, 0xff7043, 0x8e24aa]);
  const skin = rng.pick([0xf1c27d, 0xe0ac69, 0x8d5524, 0xffdbac]);
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.BoxGeometry(0.4, 0.8, 0.25), 0x37474f, { y: 0.4 }),
        part(new THREE.BoxGeometry(0.5, 0.7, 0.3), shirt, { y: 1.15 }),
        part(new THREE.SphereGeometry(0.17, 6, 5), skin, { y: 1.68 }),
      ]),
    ),
  );
  if (rng.chance(0.5)) {
    const flag = meshOf(
      merge([
        part(new THREE.BoxGeometry(0.04, 1.4, 0.04), 0x5d4037, { y: 0.7 }),
        part(
          new THREE.BoxGeometry(0.02, 0.5, 0.8),
          rng.pick([0xffeb3b, 0xd32f2f, 0x1565c0, 0xffffff]),
          { y: 1.2, z: 0.4 },
        ),
      ]),
    );
    flag.position.set(0.3, 1.2, 0);
    flag.name = 'flag';
    g.add(flag);
  }
  return g;
}

function iceCreamVan(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.BoxGeometry(2.2, 2.4, 5), 0xf8bbd0, { y: 1.6 }),
        part(new THREE.BoxGeometry(2.2, 1.4, 1.6), 0xf8bbd0, { y: 1.1, z: -3.2 }),
        part(new THREE.BoxGeometry(2.1, 0.8, 0.1), 0x9fd0ff, { y: 1.5, z: -4.02 }),
        part(new THREE.BoxGeometry(0.1, 1.2, 2.6), 0x9fd0ff, { x: 1.12, y: 2 }),
        part(new THREE.BoxGeometry(2.3, 0.3, 5.1), 0xffffff, { y: 0.55 }),
        ...[-1.6, 1.6].flatMap((z) =>
          [-1.1, 1.1].map((x) =>
            part(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 10), 0x212121, {
              x,
              y: 0.45,
              z,
              rz: Math.PI / 2,
            }),
          ),
        ),
        part(new THREE.ConeGeometry(0.7, 1.8, 8), 0xd7a56b, { y: 3.7, rx: Math.PI }),
        part(new THREE.SphereGeometry(0.75, 8, 6), 0xfff3e0, { y: 4.7 }),
        part(new THREE.SphereGeometry(0.6, 8, 6), 0xf06292, { y: 5.4 }),
        part(new THREE.SphereGeometry(0.15, 6, 4), 0xd32f2f, { y: 6.0 }),
      ]),
    ),
  );
  return g;
}

function tractor(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.BoxGeometry(1.4, 1.1, 2.8), 0xc62828, { y: 1.4, z: -0.6 }),
        part(new THREE.BoxGeometry(1.6, 1.6, 1.4), 0xc62828, { y: 2.2, z: 0.8 }),
        part(new THREE.BoxGeometry(1.5, 1.0, 1.3), 0xb3e5fc, { y: 2.4, z: 0.8 }),
        part(new THREE.BoxGeometry(1.7, 0.1, 1.6), 0x424242, { y: 3.05, z: 0.8 }),
        part(new THREE.CylinderGeometry(0.1, 0.1, 1, 6), 0x424242, { x: 0.4, y: 2.4, z: -1.6 }),
        part(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 12), 0x212121, {
          x: 0.95,
          y: 0.9,
          z: 0.8,
          rz: Math.PI / 2,
        }),
        part(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 12), 0x212121, {
          x: -0.95,
          y: 0.9,
          z: 0.8,
          rz: Math.PI / 2,
        }),
        part(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10), 0x212121, {
          x: 0.8,
          y: 0.5,
          z: -1.4,
          rz: Math.PI / 2,
        }),
        part(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10), 0x212121, {
          x: -0.8,
          y: 0.5,
          z: -1.4,
          rz: Math.PI / 2,
        }),
        part(new THREE.BoxGeometry(2.4, 1.2, 3), 0xd9b44a, { y: 1.3, z: 3.4 }),
      ]),
    ),
  );
  return g;
}

function balloon(): THREE.Group {
  const g = new THREE.Group();
  const stripes: THREE.BufferGeometry[] = [];
  const colors = [0xe53935, 0xfdd835, 0x1e88e5, 0x43a047];
  for (let i = 0; i < 8; i++) {
    stripes.push(
      part(new THREE.SphereGeometry(9, 4, 10, (i * Math.PI) / 4, Math.PI / 4), colors[i % 4], {
        y: 16,
        sy: 1.2,
      }),
    );
  }
  stripes.push(part(new THREE.BoxGeometry(2.4, 1.6, 2.4), 0x8d6e63, { y: 0.8 }));
  stripes.push(part(new THREE.ConeGeometry(4, 6, 8), colors[0], { y: 5, rx: Math.PI }));
  g.add(meshOf(merge(stripes)));
  return g;
}

function marmot(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.SphereGeometry(0.25, 6, 5), 0x8d6e63, { y: 0.35, sy: 1.5 }),
        part(new THREE.SphereGeometry(0.16, 6, 5), 0x8d6e63, { y: 0.78 }),
        part(new THREE.BoxGeometry(0.12, 0.06, 0.04), 0xffffff, { y: 0.72, z: -0.15 }),
      ]),
    ),
  );
  return g;
}

function seagull(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.SphereGeometry(0.25, 6, 4), 0xffffff, { sz: 2 }),
        part(new THREE.ConeGeometry(0.06, 0.25, 4), 0xffc107, { z: -0.6, rx: -Math.PI / 2 }),
        part(new THREE.BoxGeometry(1.8, 0.04, 0.35), 0xb0bec5, { y: 0.05 }),
        part(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 5), 0xe0b060, {
          y: -0.3,
          rz: Math.PI / 2,
        }),
      ]),
    ),
  );
  return g;
}

function cat(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    meshOf(
      merge([
        part(new THREE.BoxGeometry(0.25, 0.25, 0.6), 0xff9800, { y: 0.3 }),
        part(new THREE.BoxGeometry(0.25, 0.22, 0.22), 0xff9800, { y: 0.5, z: -0.35 }),
        part(new THREE.ConeGeometry(0.06, 0.12, 4), 0xff9800, { x: 0.08, y: 0.66, z: -0.35 }),
        part(new THREE.ConeGeometry(0.06, 0.12, 4), 0xff9800, { x: -0.08, y: 0.66, z: -0.35 }),
        part(new THREE.BoxGeometry(0.05, 0.05, 0.5), 0xff9800, { y: 0.55, z: 0.45, rx: -0.8 }),
      ]),
    ),
  );
  return g;
}

function particles(
  count: number,
  color: number,
  size: [number, number, number],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }),
    count,
  );
  mesh.frustumCulled = false;
  return mesh;
}

const tmp = new THREE.Object3D();

export function spawnEventActor(
  kind: EventKind,
  riderDist: number,
  grandmaDist: number,
  particleBudget: number,
  seed: number,
): EventActor | null {
  const rng = new SeededRandom(seed);
  const root = new THREE.Group();
  const crossing = (
    count: number,
    factory: () => THREE.Object3D,
    at: number,
    speed: number,
  ): EventActor => {
    const animals = Array.from({ length: count }, (_, i) => {
      const a = factory();
      a.userData['offset'] = { d: rng.range(-4, 4), lag: i * rng.range(0.6, 1.4) };
      root.add(a);
      return a;
    });
    return {
      root,
      update: (ctx) => {
        animals.forEach((a) => {
          const o = a.userData['offset'];
          const elapsed = ctx.progress * 10 - o.lag;
          // Cross from the right-hand field and stop on the far verge.
          const lateral = 16 - Math.max(0, elapsed) * speed;
          ctx.place(a, at + o.d, Math.max(-7, lateral), 0, -Math.PI / 2);
          a.position.y += Math.abs(Math.sin(ctx.time * 6 + o.lag)) * 0.08;
        });
      },
    };
  };

  switch (kind) {
    case 'cows':
      return crossing(3, () => meshOf((cachedCow ??= cowGeometry())), grandmaDist + 14, 2.6);
    case 'sheep':
      return crossing(9, () => meshOf((cachedSheep ??= sheepGeometry())), grandmaDist + 12, 3.2);
    case 'geese': {
      const flock = Array.from({ length: 5 }, () => goose());
      flock.forEach((g) => root.add(g));
      return {
        root,
        update: (ctx) =>
          flock.forEach((g, i) => {
            ctx.place(g, ctx.grandmaDist - 2.2 - i * 1.1, -1.2 + Math.sin(i * 2.1) * 0.9, 0);
            g.children.forEach((w) => {
              if (w.name === 'wing')
                w.rotation.z = w.userData['side'] * Math.sin(ctx.time * 18 + i) * 0.7;
            });
          }),
      };
    }
    case 'iceCream': {
      const van = iceCreamVan();
      root.add(van);
      const at = grandmaDist + 22;
      return { root, update: (ctx) => ctx.place(van, at, -6, 0) };
    }
    case 'cat': {
      const c = cat();
      root.add(c);
      return {
        root,
        update: (ctx) =>
          ctx.place(
            c,
            ctx.grandmaDist + 1 + ctx.progress * 25,
            -1.2 - ctx.progress * 6,
            Math.abs(Math.sin(ctx.time * 12)) * 0.15,
          ),
      };
    }
    case 'seagull': {
      const gull = seagull();
      root.add(gull);
      return {
        root,
        update: (ctx) => {
          const a = ctx.time * 2;
          ctx.place(
            gull,
            ctx.grandmaDist + 3 + Math.sin(a) * 4,
            -1.2 + Math.cos(a) * 3,
            3.5 + Math.sin(a * 1.7) * 0.6,
          );
          gull.rotation.z = Math.sin(ctx.time * 10) * 0.25;
        },
      };
    }
    case 'tractor': {
      const t = tractor();
      root.add(t);
      return {
        root,
        update: (ctx) =>
          ctx.place(
            t,
            ctx.riderDist + 13 - (ctx.progress > 0.9 ? (ctx.progress - 0.9) * 200 : 0),
            1.3,
            0,
          ),
      };
    }
    case 'balloon': {
      const b = balloon();
      root.add(b);
      const at = riderDist + 220;
      return {
        root,
        update: (ctx) =>
          ctx.place(b, at, 70, 25 + ctx.progress * 40 + Math.sin(ctx.time) * 1.5, 0, true),
      };
    }
    case 'marmots': {
      const group = Array.from({ length: 3 }, () => marmot());
      group.forEach((m) => root.add(m));
      const at = riderDist + 28;
      return {
        root,
        update: (ctx) =>
          group.forEach((m, i) => {
            const pop = Math.max(0, Math.sin(ctx.time * 1.5 + i * 2)) * 0.7 - 0.4;
            ctx.place(m, at + i * 2.5, 7 + i, pop, Math.PI);
          }),
      };
    }
    case 'spectators': {
      const crowd = Array.from({ length: 18 }, () => person(rng));
      const spots = crowd.map((p, i) => {
        root.add(p);
        return {
          d: riderDist + 18 + i * 3.2 + rng.range(-1, 1),
          lat: (i % 2 ? 1 : -1) * rng.range(4.4, 6.5),
          phase: rng.range(0, 6),
        };
      });
      return {
        root,
        update: (ctx) =>
          crowd.forEach((p, i) => {
            const s = spots[i];
            ctx.place(
              p,
              s.d,
              s.lat,
              Math.max(0, Math.sin(ctx.time * 8 + s.phase)) * 0.35,
              s.lat > 0 ? -Math.PI / 2 : Math.PI / 2,
            );
            const flag = p.getObjectByName('flag');
            if (flag) flag.rotation.z = Math.sin(ctx.time * 6 + s.phase) * 0.6;
          }),
      };
    }
    case 'tailwind':
    case 'headwind': {
      const count = Math.min(120, Math.round(particleBudget / 6));
      const leaves = particles(
        count,
        kind === 'tailwind' ? 0xd4a017 : 0x9e9e9e,
        kind === 'tailwind' ? [0.25, 0.04, 0.18] : [1.4, 0.02, 0.02],
      );
      root.add(leaves);
      const seeds = Array.from({ length: count }, () => [
        rng.range(-30, 40),
        rng.range(-12, 12),
        rng.range(0.3, 4),
        rng.range(0, 6),
      ]);
      const dir = kind === 'tailwind' ? 1 : -1;
      return {
        root,
        update: (ctx) => {
          seeds.forEach((s, i) => {
            const along = ((s[0] + dir * ctx.time * 14 + 70) % 70) - 30;
            ctx.place(
              tmp,
              ctx.riderDist + along,
              s[1],
              s[2] + Math.sin(ctx.time * 3 + s[3]) * 0.4,
              0,
              true,
            );
            tmp.rotation.x += ctx.time * 3 + s[3];
            tmp.updateMatrix();
            leaves.setMatrixAt(i, tmp.matrix);
          });
          leaves.instanceMatrix.needsUpdate = true;
        },
      };
    }
    case 'rain': {
      const count = Math.min(1500, particleBudget);
      const drops = particles(count, 0xaec6e8, [0.02, 0.7, 0.02]);
      root.add(drops);
      const seeds = Array.from({ length: count }, () => [
        rng.range(-25, 45),
        rng.range(-25, 25),
        rng.range(0, 14),
      ]);
      return {
        root,
        update: (ctx) => {
          seeds.forEach((s, i) => {
            const fall = (s[2] - ctx.time * 16) % 14;
            ctx.place(tmp, ctx.riderDist + s[0], s[1], fall < 0 ? fall + 14 : fall, 0, true);
            tmp.rotation.set(0.15, 0, 0);
            tmp.updateMatrix();
            drops.setMatrixAt(i, tmp.matrix);
          });
          drops.instanceMatrix.needsUpdate = true;
        },
      };
    }
    case 'puncture':
    case 'selfie':
      return null;
  }
}

/** Free an actor's GPU resources (shared cow/sheep geometry is kept). */
export function disposeActor(actor: EventActor): void {
  actor.root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
      if (o.geometry !== cachedCow && o.geometry !== cachedSheep) o.geometry.dispose();
      if (o.material !== mat) (o.material as THREE.Material).dispose();
    }
  });
  actor.root.removeFromParent();
}
