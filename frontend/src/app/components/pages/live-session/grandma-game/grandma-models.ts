import * as THREE from 'three';

/** Low-poly model builders for the grandma game. Forward is -Z, up is +Y. */

const UP = new THREE.Vector3(0, 1, 0);

export function mat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, ...extra });
}

function bar(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, dir.length(), 6),
    material,
  );
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function wheel(z: number, tyre: THREE.Material, spoke: THREE.Material) {
  const group = new THREE.Group();
  group.position.set(0, 0.35, z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.04, 6, 20), tyre);
  rim.rotation.y = Math.PI / 2;
  group.add(rim);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.68, 0.02), spoke);
    s.rotation.x = (i * Math.PI) / 3;
    group.add(s);
  }
  return group;
}

export interface BikeModel {
  root: THREE.Group;
  wheels: THREE.Group[];
  legs: THREE.Group[];
}

function bike(frameColor: number, dutch: boolean): BikeModel {
  const root = new THREE.Group();
  const frame = mat(frameColor, { metalness: 0.3 });
  const dark = mat(0x222222);
  const chrome = mat(0xcccccc, { metalness: 0.8, roughness: 0.3 });
  const wheels = [wheel(0.55, dark, chrome), wheel(-0.55, dark, chrome)];
  root.add(...wheels);

  const rear = v(0, 0.35, 0.55);
  const front = v(0, 0.35, -0.55);
  const bb = v(0, 0.35, 0.05);
  const seat = dutch ? v(0, 0.95, 0.2) : v(0, 0.95, 0.25);
  const head = dutch ? v(0, 1.05, -0.45) : v(0, 0.92, -0.42);
  root.add(
    bar(rear, bb, 0.025, frame),
    bar(rear, seat, 0.025, frame),
    bar(bb, seat, 0.03, frame),
    bar(dutch ? bb : seat, head, 0.03, frame),
    bar(bb, head, 0.03, frame),
    bar(head, front, 0.025, frame),
  );
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.26), dark);
  saddle.position.copy(seat).add(v(0, 0.03, 0));
  root.add(saddle);

  const barY = dutch ? 1.15 : 0.95;
  const barZ = dutch ? -0.3 : -0.48;
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), chrome);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, barY, barZ);
  root.add(handlebar, bar(head, v(0, barY, barZ), 0.02, chrome));

  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.1, seat.y, seat.z - 0.05);
    leg.add(bar(v(0, 0, 0), v(0, -0.62, -0.15), 0.055, mat(dutch ? 0x7a4fa0 : 0x1a1a2e)));
    root.add(leg);
    return leg;
  });

  return { root, wheels, legs };
}

export type RiderModel = BikeModel;

export function buildRider(): RiderModel {
  const model = bike(0x2b6cb0, false);
  const jersey = mat(0xff9d00);
  const skin = mat(0xf1c27d);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.6, 0.22), jersey);
  torso.position.set(0, 1.18, -0.02);
  torso.rotation.x = -0.9;
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin);
  headMesh.position.set(0, 1.42, -0.36);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0xffffff),
  );
  helmet.position.copy(headMesh.position).add(v(0, 0.02, 0));
  const arms = [-1, 1].map((s) =>
    bar(v(s * 0.17, 1.35, -0.2), v(s * 0.2, 0.97, -0.48), 0.04, jersey),
  );
  model.root.add(torso, headMesh, helmet, ...arms);
  return model;
}

export interface GrandmaModel extends BikeModel {
  wavingArm: THREE.Group;
  flames: THREE.Mesh[];
  body: THREE.Group;
}

export function buildGrandma(): GrandmaModel {
  const model = bike(0x2f855a, true);
  const body = new THREE.Group();
  model.root.add(body);

  const cardigan = mat(0xf687b3);
  const skin = mat(0xf5d0b0);
  const hair = mat(0xdddddd);

  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 8), mat(0x7a4fa0));
  skirt.position.set(0, 1.05, 0.18);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.24), cardigan);
  torso.position.set(0, 1.42, 0.15);
  torso.rotation.x = -0.1;
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin);
  headMesh.position.set(0, 1.82, 0.08);
  const curls = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 1.8),
    hair,
  );
  curls.position.copy(headMesh.position).add(v(0, 0.03, 0.02));
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), hair);
  bun.position.copy(headMesh.position).add(v(0, 0.12, 0.12));
  const glassMat = mat(0x333333, { metalness: 0.6 });
  const glasses = [-1, 1].map((s) => {
    const g = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 4, 12), glassMat);
    g.position.copy(headMesh.position).add(v(s * 0.06, 0, -0.14));
    return g;
  });
  const steeringArm = bar(v(0.18, 1.55, 0.1), v(0.2, 1.16, -0.3), 0.045, cardigan);
  body.add(skirt, torso, headMesh, curls, bun, ...glasses, steeringArm);

  const wavingArm = new THREE.Group();
  wavingArm.position.set(-0.2, 1.6, 0.12);
  wavingArm.add(bar(v(0, 0, 0), v(-0.1, -0.4, -0.3), 0.045, cardigan));
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), skin);
  hand.position.set(-0.1, -0.42, -0.32);
  wavingArm.add(hand);
  body.add(wavingArm);

  // Basket with a baguette and tulips.
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.28), mat(0xa0703c));
  basket.position.set(0, 1.0, -0.62);
  const baguette = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 6), mat(0xe0b060));
  baguette.position.set(0.08, 1.2, -0.62);
  baguette.rotation.x = 0.4;
  const bell = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 6),
    mat(0xffd700, { metalness: 0.9 }),
  );
  bell.position.set(0.18, 1.2, -0.3);
  model.root.add(basket, baguette, bell);
  [0xe53e3e, 0xecc94b, 0xed64a6].forEach((c, i) => {
    const tulip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), mat(c));
    tulip.position.set(-0.1 + i * 0.06, 1.2, -0.68);
    model.root.add(tulip);
  });

  // Rocket boosters strapped to her back.
  const flames: THREE.Mesh[] = [];
  [-1, 1].forEach((s) => {
    const rocket = new THREE.Group();
    rocket.position.set(s * 0.2, 1.45, 0.38);
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8),
      mat(0xb0b0b0, { metalness: 0.7 }),
    );
    tube.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.15, 8), mat(0xe53e3e));
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.32;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.6, 8),
      new THREE.MeshBasicMaterial({ color: 0xff7a00, transparent: true, opacity: 0.9 }),
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = 0.55;
    rocket.add(tube, nose, flame);
    body.add(rocket);
    flames.push(flame);
  });

  return { ...model, wavingArm, flames, body };
}

export function buildTree(): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1, 6), mat(0x6b4423));
  trunk.position.y = 0.5;
  const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2, 7), mat(0x2f855a));
  leaves.position.y = 1.9;
  tree.add(trunk, leaves);
  return tree;
}

export function buildWindmill(): { root: THREE.Group; blades: THREE.Group } {
  const root = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 5, 8), mat(0x8b5a2b));
  tower.position.y = 2.5;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1, 8), mat(0x553322));
  cap.position.y = 5.5;
  const blades = new THREE.Group();
  blades.position.set(1, 4.8, 0);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6, 0.45), mat(0xf7fafc));
    blade.position.y = 1.3;
    const arm = new THREE.Group();
    arm.rotation.x = (i * Math.PI) / 2;
    arm.add(blade);
    blades.add(arm);
  }
  root.add(tower, cap, blades);
  return { root, blades };
}

export function buildHouse(color: number): THREE.Group {
  const house = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2, 1.8, 2), mat(color));
  walls.position.y = 0.9;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.2, 4), mat(0x9b2c2c));
  roof.position.y = 2.4;
  roof.rotation.y = Math.PI / 4;
  house.add(walls, roof);
  return house;
}
