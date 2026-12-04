import * as THREE from 'three';

/** Low-poly riders with simple poses. Forward is -Z, up is +Y, origin between the wheels. */

const UP = new THREE.Vector3(0, 1, 0);
const WHEEL_RADIUS = 0.35;

export function mat(color: number, extra: THREE.MeshLambertMaterialParameters = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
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
  group.position.set(0, WHEEL_RADIUS, z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS, 0.04, 6, 20), tyre);
  rim.rotation.y = Math.PI / 2;
  group.add(rim);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.68, 0.02), spoke);
    s.rotation.x = (i * Math.PI) / 3;
    group.add(s);
  }
  return group;
}

export interface PoseInput {
  dt: number;
  time: number;
  /** m/s */
  speed: number;
  gradient: number;
}

/** A bike + rider that can be posed every frame. */
export abstract class BikeRig {
  readonly root = new THREE.Group();
  /** Everything above the saddle: leans, stands, waves. */
  protected readonly upper = new THREE.Group();
  protected readonly wheels: THREE.Group[];
  protected readonly legs: THREE.Group[];
  protected crank = Math.random() * Math.PI;

  protected constructor(frameColor: number, legColor: number, dutch: boolean) {
    const frame = mat(frameColor);
    const dark = mat(0x222222);
    const chrome = mat(0xcccccc);
    this.wheels = [wheel(0.55, dark, chrome), wheel(-0.55, dark, chrome)];
    this.root.add(...this.wheels, this.upper);

    const rear = v(0, 0.35, 0.55);
    const front = v(0, 0.35, -0.55);
    const bb = v(0, 0.35, 0.05);
    const seat = dutch ? v(0, 0.95, 0.2) : v(0, 0.95, 0.25);
    const head = dutch ? v(0, 1.05, -0.45) : v(0, 0.92, -0.42);
    this.root.add(
      bar(rear, bb, 0.025, frame),
      bar(rear, seat, 0.025, frame),
      bar(bb, seat, 0.03, frame),
      bar(dutch ? bb : seat, head, 0.03, frame),
      bar(bb, head, 0.03, frame),
      bar(head, front, 0.025, frame),
    );
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.26), dark);
    saddle.position.copy(seat).add(v(0, 0.03, 0));
    const barY = dutch ? 1.15 : 0.95;
    const barZ = dutch ? -0.3 : -0.48;
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), chrome);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, barY, barZ);
    this.root.add(saddle, handlebar, bar(head, v(0, barY, barZ), 0.02, chrome));

    const legMat = mat(legColor);
    this.legs = [-1, 1].map((side) => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.1, seat.y, seat.z - 0.05);
      leg.add(bar(v(0, 0, 0), v(0, -0.62, -0.15), 0.055, legMat));
      this.root.add(leg);
      return leg;
    });
  }

  protected spin(input: PoseInput): void {
    const travel = input.speed * input.dt;
    this.wheels.forEach((w) => (w.rotation.x -= travel / WHEEL_RADIUS));
    // Cadence ~ speed, but keeps turning slowly on climbs (lower gear).
    const cadence = input.speed > 0.3 ? 4 + Math.min(6, input.speed * 0.35) : 0;
    this.crank += cadence * input.dt;
  }

  protected pedal(amplitude: number, stopped: boolean): void {
    this.legs.forEach((leg, i) => {
      leg.rotation.x = stopped
        ? i === 0
          ? 0.6
          : -0.2
        : Math.sin(this.crank + i * Math.PI) * amplitude;
      leg.position.y = stopped && i === 0 ? 0.85 : 0.95;
    });
  }

  abstract pose(input: PoseInput): void;
}

export class RiderRig extends BikeRig {
  constructor() {
    super(0x2b6cb0, 0x1a1a2e, false);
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
    this.upper.add(torso, headMesh, helmet, ...arms);
  }

  /** Climbs steeper than ~7% make the rider stand and rock the bike ("en danseuse"). */
  pose(input: PoseInput): void {
    this.spin(input);
    const standing = input.gradient > 0.07 && input.speed > 0.5;
    const target = standing ? 1 : 0;
    const k = 1 - Math.exp(-4 * input.dt);
    const s =
      (this.upper.userData['stand'] ?? 0) + (target - (this.upper.userData['stand'] ?? 0)) * k;
    this.upper.userData['stand'] = s;
    this.upper.position.set(0, s * 0.18, -s * 0.12);
    this.root.rotation.z = s * Math.sin(this.crank) * 0.12;
    this.pedal(0.45 + s * 0.15, input.speed < 0.3);
  }
}

export interface GrandmaPose extends PoseInput {
  rocket: number;
  waving: boolean;
  selfie: boolean;
  hasBaguette: boolean;
  catInBasket: boolean;
}

export class GrandmaRig extends BikeRig {
  private readonly wavingArm = new THREE.Group();
  private readonly phone: THREE.Mesh;
  private readonly baguette: THREE.Mesh;
  private readonly cat: THREE.Group;
  private readonly flames: THREE.Mesh[] = [];
  private readonly headGroup = new THREE.Group();

  constructor() {
    super(0x2f855a, 0x7a4fa0, true);
    const cardigan = mat(0xf687b3);
    const skin = mat(0xf5d0b0);
    const hair = mat(0xdddddd);

    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 8), mat(0x7a4fa0));
    skirt.position.set(0, 1.05, 0.18);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.24), cardigan);
    torso.position.set(0, 1.42, 0.15);
    torso.rotation.x = -0.1;
    this.headGroup.position.set(0, 1.82, 0.08);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin);
    const curls = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 1.8),
      hair,
    );
    curls.position.set(0, 0.03, 0.02);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), hair);
    bun.position.set(0, 0.12, 0.12);
    const glassMat = mat(0x333333);
    const glasses = [-1, 1].map((s) => {
      const g = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 4, 12), glassMat);
      g.position.set(s * 0.06, 0, -0.14);
      return g;
    });
    this.headGroup.add(headMesh, curls, bun, ...glasses);
    const steeringArm = bar(v(0.18, 1.55, 0.1), v(0.2, 1.16, -0.3), 0.045, cardigan);
    this.upper.add(skirt, torso, this.headGroup, steeringArm);

    this.wavingArm.position.set(-0.2, 1.6, 0.12);
    this.wavingArm.add(bar(v(0, 0, 0), v(-0.1, -0.4, -0.3), 0.045, cardigan));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), skin);
    hand.position.set(-0.1, -0.42, -0.32);
    this.phone = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.14, 0.015),
      mat(0x111111, { emissive: 0x2244ff, emissiveIntensity: 0.6 }),
    );
    this.phone.position.set(-0.1, -0.5, -0.34);
    this.phone.visible = false;
    this.wavingArm.add(hand, this.phone);
    this.upper.add(this.wavingArm);

    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.28), mat(0xa0703c));
    basket.position.set(0, 1.0, -0.62);
    this.baguette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.55, 6),
      mat(0xe0b060),
    );
    this.baguette.position.set(0.08, 1.2, -0.62);
    this.baguette.rotation.x = 0.4;
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 8, 6),
      mat(0xffd700, { emissive: 0x332200 }),
    );
    bell.position.set(0.18, 1.2, -0.3);
    this.cat = new THREE.Group();
    const catHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.14), mat(0xff9800));
    const ears = [-1, 1].map((s) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.08, 4), mat(0xff9800));
      ear.position.set(s * 0.05, 0.1, 0);
      return ear;
    });
    this.cat.add(catHead, ...ears);
    this.cat.position.set(-0.08, 1.17, -0.66);
    this.root.add(basket, this.baguette, bell, this.cat);
    [0xe53e3e, 0xecc94b, 0xed64a6].forEach((c, i) => {
      const tulip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), mat(c));
      tulip.position.set(0.02 + i * 0.05, 1.18, -0.56);
      this.root.add(tulip);
    });

    [-1, 1].forEach((s) => {
      const rocket = new THREE.Group();
      rocket.position.set(s * 0.2, 1.45, 0.38);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), mat(0xb0b0b0));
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
      this.upper.add(rocket);
      this.flames.push(flame);
    });
  }

  pose(input: GrandmaPose): void {
    this.spin(input);
    const stopped = input.speed < 0.4;
    this.pedal(0.4, stopped);
    const flicker = 0.75 + Math.sin(input.time * 40) * 0.25;
    this.flames.forEach((f) => {
      f.visible = input.rocket > 0.05;
      f.scale.set(input.rocket, input.rocket * flicker * 1.6, input.rocket);
    });
    const shake = input.rocket > 0.5 ? Math.sin(input.time * 50) * 0.015 : 0;
    this.upper.position.y = Math.sin(input.time * 6) * 0.015 + shake;

    // Selfie: twist round and hold the phone up towards the rider behind her.
    this.upper.rotation.y = THREE.MathUtils.damp(
      this.upper.rotation.y,
      input.selfie ? 0.9 : 0,
      5,
      input.dt,
    );
    this.phone.visible = input.selfie;
    if (input.selfie) {
      this.wavingArm.rotation.set(1.4, 0, -0.6);
    } else if (input.waving) {
      this.wavingArm.rotation.set(0.6, 0, -2.2 + Math.sin(input.time * 10) * 0.5);
    } else {
      this.wavingArm.rotation.set(0, 0, 0);
    }
    this.headGroup.rotation.y = input.waving ? 0.6 : 0;
    this.baguette.visible = input.hasBaguette;
    this.cat.visible = input.catInBasket;
    this.cat.position.y = 1.17 + Math.max(0, Math.sin(input.time * 2.3)) * 0.05;
  }
}
