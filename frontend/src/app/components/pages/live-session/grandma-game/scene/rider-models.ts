import * as THREE from 'three';
import {
  blobShadow,
  bibTexture,
  CALF_PROFILE,
  fabric,
  FOREARM_PROFILE,
  kitTexture,
  knitTexture,
  Limb,
  skinMaterial,
  solveTwoBone,
  THIGH_PROFILE,
  Trunk,
  UPPER_ARM_PROFILE,
  wickerTexture,
} from './avatar-parts';
import { BuiltBike, dutchBike, Materials, roadBike, standard, v3 } from './bike-builder';
import { softShadow } from './surface-textures';

/**
 * Animated cyclists. Each rig is a detailed bike plus a body whose legs and arms are solved
 * with two-bone IK every frame, so the knees really follow the pedals and the hands stay on
 * the bars. Forward is -Z, up is +Y, origin on the ground between the wheels.
 */

export interface PoseInput {
  dt: number;
  time: number;
  /** m/s */
  speed: number;
  gradient: number;
  /** Real pedalling cadence from the sensors (rpm); derived from speed when missing. */
  cadence?: number;
  /** Power over target (1 = on target): drives posture, breathing and the face. */
  effort?: number;
}

interface BodySpec {
  thigh: number;
  shin: number;
  upperArm: number;
  forearm: number;
  hipHalf: number;
  shoulderHalf: number;
}

const KNEE_POLE = v3(0, 0.45, -1);
const shadowTexture = (() => {
  let t: THREE.Texture | undefined;
  return () => (t ??= softShadow());
})();

export abstract class BikeRig {
  readonly root = new THREE.Group();
  protected readonly bike: BuiltBike;
  protected crank = Math.random() * Math.PI * 2;
  protected readonly thighs: Limb[];
  protected readonly shins: Limb[];
  protected readonly upperArms: Limb[];
  protected readonly forearms: Limb[];
  protected readonly shoes: THREE.Mesh[];
  protected readonly hands: THREE.Mesh[];
  protected readonly torso: Trunk;
  protected readonly neck: Limb;
  protected readonly head = new THREE.Group();
  protected readonly hip = new THREE.Vector3();
  protected readonly shoulder = new THREE.Vector3();
  protected readonly handTargets = [new THREE.Vector3(), new THREE.Vector3()];
  protected readonly deltoids: THREE.Mesh[];
  /** 0..1: feet leave the pedals and stretch forward (grandma on rockets). */
  protected feetUp = 0;
  /** Where lifted feet go (right side; left is mirrored). */
  protected readonly liftedFoot = v3(0.2, 0.6, -0.55);
  /** 0..1 coasting: the cranks stop with the pedals level. */
  protected coast = 0;
  protected readonly armPoles = [v3(1, -0.4, 0.6), v3(-1, -0.4, 0.6)];
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly joint = new THREE.Vector3();
  private readonly end = new THREE.Vector3();

  protected constructor(
    bike: BuiltBike,
    protected readonly spec: BodySpec,
    mats: {
      thigh: THREE.Material;
      shin: THREE.Material;
      upperArm: THREE.Material;
      forearm: THREE.Material;
      torso: THREE.Material;
      skin: THREE.Material;
      shoe: THREE.Material;
      glove: THREE.Material;
    },
    torsoLength: number,
    torsoRadius: number,
    /** Start/end radii of the leg segments (athletes get proper thighs and calves). */
    legRadii: { thigh: [number, number]; shin: [number, number] } = {
      thigh: [0.075, 0.056],
      shin: [0.054, 0.038],
    },
    torsoShape = { chest: 1, waist: 1 },
  ) {
    this.bike = bike;
    this.root.add(bike.root, blobShadow(shadowTexture()));
    const side = [0, 1];
    this.thighs = side.map(
      () => new Limb(spec.thigh, ...legRadii.thigh, mats.thigh, true, THIGH_PROFILE),
    );
    this.shins = side.map(
      () => new Limb(spec.shin, ...legRadii.shin, mats.shin, true, CALF_PROFILE),
    );
    this.upperArms = side.map(
      () => new Limb(spec.upperArm, 0.05, 0.042, mats.upperArm, true, UPPER_ARM_PROFILE),
    );
    this.forearms = side.map(
      () => new Limb(spec.forearm, 0.04, 0.031, mats.forearm, false, FOREARM_PROFILE),
    );
    // Rounded shoulders where the arms meet the trunk.
    this.deltoids = side.map(() => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), mats.upperArm);
      d.scale.set(1, 0.9, 1.05);
      return d;
    });
    this.shoes = side.map(() => {
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 4, 10), mats.shoe);
      shoe.rotation.order = 'YXZ';
      return shoe;
    });
    this.hands = side.map(() => {
      // A closed fist around the bar, longer than it is wide.
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 8), mats.glove);
      hand.scale.set(0.95, 0.85, 1.3);
      return hand;
    });
    this.torso = new Trunk(torsoLength, torsoRadius, mats.torso, 1.3, 0.85, torsoShape);
    this.neck = new Limb(0.09, 0.048, 0.045, mats.skin, false);
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mats.thigh);
    pelvis.scale.set(0.16, 0.1, 0.14);
    pelvis.userData['pelvis'] = true;
    this.root.add(
      ...this.thighs.map((l) => l.mesh),
      ...this.shins.map((l) => l.mesh),
      ...this.upperArms.map((l) => l.mesh),
      ...this.forearms.map((l) => l.mesh),
      ...this.shoes,
      ...this.hands,
      ...this.deltoids,
      this.torso.mesh,
      this.neck.mesh,
      this.head,
      pelvis,
    );
    this.pelvis = pelvis;
  }

  protected readonly pelvis: THREE.Mesh;

  /** Cadence when no sensor reports one: ~85-95 rpm on the flat, lower on steep climbs. */
  protected naturalCadence(input: PoseInput): number {
    return Math.min(95, 45 + input.speed * 6) - Math.max(0, input.gradient) * 120;
  }

  protected spin(input: PoseInput): boolean {
    const travel = input.speed * input.dt;
    const r = this.bike.geometry.wheelRadius;
    this.bike.wheels.forEach((w) => (w.rotation.x -= travel / r));
    const stopped = input.speed < 0.3;
    const rpm = stopped
      ? 0
      : input.cadence && input.cadence > 0
        ? Math.min(140, input.cadence)
        : this.naturalCadence(input);
    const pedalling = (Math.max(0, rpm) * Math.PI * 2) / 60;
    if (this.coast > 0.5) {
      // Freewheeling: the cranks settle with the pedals level, the way riders descend.
      const level = Math.PI / 2 + Math.round((this.crank - Math.PI / 2) / Math.PI) * Math.PI;
      this.crank = THREE.MathUtils.damp(this.crank, level, 5, input.dt);
    } else {
      this.crank += pedalling * input.dt;
    }
    this.bike.crankset.rotation.x = -this.crank;
    this.bike.pedals[0].rotation.x = this.crank;
    this.bike.pedals[1].rotation.x = this.crank - Math.PI;
    return stopped;
  }

  /** Solves legs, arms and trunk from the current hip/shoulder/hand targets. */
  protected solveBody(): void {
    const g = this.bike.geometry;
    const { thigh, shin, upperArm, forearm, hipHalf, shoulderHalf } = this.spec;
    const c = g.crank;
    this.pelvis.position.copy(this.hip);
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const angle = this.crank + (i === 0 ? 0 : Math.PI);
      const pedal = this.a.set(
        s * 0.11,
        g.bb.y + c * Math.cos(angle),
        g.bb.z - c * Math.sin(angle),
      );
      const ankle = this.b.copy(pedal).add(v3(0, 0.075, 0.055));
      if (this.feetUp > 0) {
        const lifted = v3(s * this.liftedFoot.x, this.liftedFoot.y, this.liftedFoot.z);
        ankle.lerp(lifted, this.feetUp);
        pedal.lerp(lifted, this.feetUp);
      }
      const hip = v3(s * hipHalf, this.hip.y, this.hip.z);
      solveTwoBone(hip, ankle, thigh, shin, KNEE_POLE, this.joint, this.end);
      this.thighs[i].point(hip, this.joint);
      this.shins[i].point(this.joint, this.end);
      const shoe = this.shoes[i];
      shoe.position.copy(pedal).add(v3(0, 0.035, -0.02));
      shoe.rotation.set(Math.PI / 2 + Math.sin(angle) * 0.22 * (1 - this.feetUp), 0, 0);
      this.onLeg(i, hip, this.joint, this.end);

      const shoulder = v3(s * shoulderHalf, this.shoulder.y, this.shoulder.z);
      solveTwoBone(
        shoulder,
        this.handTargets[i],
        upperArm,
        forearm,
        this.armPoles[i],
        this.joint,
        this.end,
      );
      this.upperArms[i].point(shoulder, this.joint);
      this.deltoids[i].position.copy(shoulder).add(v3(s * 0.012, 0.015, 0));
      this.forearms[i].point(this.joint, this.end);
      this.hands[i].position.copy(this.end);
    }
    this.torso.point(this.hip, this.shoulder);
    const headBase = this.a.copy(this.shoulder).add(this.neckOffset);
    this.neck.point(this.shoulder.clone().add(v3(0, 0.04, 0)), headBase);
    this.head.position.copy(headBase);
  }

  protected abstract readonly neckOffset: THREE.Vector3;
  /** Hook for leg extras (knees, socks, skirt). */
  protected onLeg(
    _i: number,
    _hip: THREE.Vector3,
    _knee: THREE.Vector3,
    _ankle: THREE.Vector3,
  ): void {
    // No extras by default.
  }

  abstract pose(input: PoseInput): void;
}

function bikeMaterials(paint: number, accent: number, roughPaint = 0.32): Materials {
  return {
    paint: standard(paint, roughPaint, 0.45),
    dark: standard(0x1b1d21, 0.5, 0.3),
    chrome: standard(0xd8dde3, 0.3, 1),
    tyre: standard(0x18181a, 0.85, 0),
    rim: standard(0x222428, 0.35, 0.6),
    accent: standard(accent, 0.5, 0.1),
  };
}

export interface RiderPose extends PoseInput {
  /** -1..1: turn the head towards a companion on the left (+) or right (-). */
  glance?: number;
}

export class RiderRig extends BikeRig {
  protected readonly neckOffset = v3(0, 0.1, -0.1);
  private readonly knees: THREE.Mesh[];
  private readonly socks: Limb[];
  private readonly mouth: THREE.Mesh;
  private stand = 0;
  private tuck = 0;
  private effort = 1;
  private breath = 0;

  constructor() {
    const skin = skinMaterial(0xd29a72);
    // Lycra: dark bibs with a cool sheen, the jersey with a sheen of its own colour.
    const bibs = fabric(0x111318, 0.5, { color: 0x8a94a8, amount: 0.6, roughness: 0.35 });
    const navy = fabric(0x1a2233, 0.6, { color: 0x6c7ea0, amount: 0.5, roughness: 0.4 });
    const jersey = fabric(
      0xffffff,
      0.6,
      { color: 0xffc08a, amount: 0.45, roughness: 0.4 },
      { map: kitTexture('#1a2233', '#ff8a1f', '#e2471b') },
    );
    const white = standard(0xf4f4f2, 0.4);
    super(
      roadBike({ ...bikeMaterials(0x15171c, 0xff7a1a, 0.5), paint: standard(0x15171c, 0.5, 0.5) }),
      { thigh: 0.45, shin: 0.45, upperArm: 0.3, forearm: 0.29, hipHalf: 0.09, shoulderHalf: 0.17 },
      {
        thigh: bibs,
        shin: skin,
        upperArm: navy,
        forearm: skin,
        torso: jersey,
        skin,
        shoe: white,
        glove: bibs,
      },
      0.4,
      0.13,
      { thigh: [0.082, 0.06], shin: [0.06, 0.036] },
      // Athletic V: broad across the shoulders, narrow at the waist.
      { chest: 1.08, waist: 0.86 },
    );
    this.knees = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 8), skin));
    this.socks = [0, 1].map(() => new Limb(0.1, 0.04, 0.045, white, false));
    const sockBand = standard(0xff7a1a, 0.5);
    this.socks.forEach((s) => {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.018, 14), sockBand);
      band.position.y = 0.075;
      s.mesh.add(band);
    });
    this.root.add(...this.knees, ...this.socks.map((s) => s.mesh));
    this.dressTorso();
    this.dressShoes();
    this.mouth = this.buildHead(skin);
  }

  /** Bib number and the three rear pockets, on the back (+Z) of the jersey. */
  private dressTorso(): void {
    const bib = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.11),
      standard(0xffffff, 0.7, 0, { map: bibTexture('KOVAL', '42', '#e2471b') }),
    );
    bib.position.set(0, 0.24, 0.117);
    bib.rotation.x = -0.12;
    const pocketMat = standard(0xd93f17, 0.6);
    const pockets = [-1, 0, 1].map((i) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.02), pocketMat);
      p.position.set(i * 0.085, 0.02, 0.105 - Math.abs(i) * 0.02);
      p.rotation.y = i * 0.35;
      return p;
    });
    this.torso.mesh.add(bib, ...pockets);
  }

  /** Two-tone road shoes: white upper, carbon sole, a little retention dial. */
  private dressShoes(): void {
    const sole = standard(0x1b1d22, 0.35, 0.4);
    const dial = standard(0xff7a1a, 0.4, 0.2);
    this.shoes.forEach((shoe) => {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.022), sole);
      s.position.z = 0.032;
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12), dial);
      d.position.set(0, -0.02, -0.04);
      d.rotation.x = Math.PI / 2;
      shoe.add(s, d);
    });
  }

  /** Skull with ears and nose, vented road helmet with straps, mirrored wrap-around shades. */
  private buildHead(skin: THREE.Material): THREE.Mesh {
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.098, 22, 16), skin);
    skull.scale.set(0.9, 1, 1.05);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10), skin);
    jaw.scale.set(1, 0.75, 1);
    jaw.position.set(0, -0.05, -0.03);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.04, 8), skin);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, -0.012, -0.108);
    const ears = [-1, 1].map((s) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), skin);
      ear.scale.set(0.45, 1, 0.8);
      ear.position.set(s * 0.088, -0.005, 0.005);
      return ear;
    });

    const shell = standard(0xf5f6f7, 0.3, 0.15);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.123, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      shell,
    );
    helmet.scale.set(1, 0.9, 1.28);
    helmet.position.set(0, 0.025, 0.02);
    helmet.rotation.x = -0.22;
    const vent = standard(0x15171c, 0.6);
    const vents = [-0.055, 0, 0.055].map((x) => {
      const v = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.1, 4, 8), vent);
      v.rotation.x = Math.PI / 2 - 0.3;
      v.position.set(x, 0.135 - Math.abs(x) * 0.4, 0.0);
      return v;
    });
    const stripe = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 28, 12, Math.PI * 0.94, Math.PI * 0.12, 0, Math.PI * 0.5),
      standard(0xff7a1a, 0.4),
    );
    stripe.scale.copy(helmet.scale);
    stripe.position.copy(helmet.position);
    stripe.rotation.copy(helmet.rotation);
    const strapMat = standard(0x15171c, 0.7);
    const straps = [-1, 1].map((s) => {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5), strapMat);
      strap.position.set(s * 0.082, -0.04, -0.01);
      strap.rotation.z = s * 0.12;
      return strap;
    });

    const frame = new THREE.Mesh(
      new THREE.CylinderGeometry(0.102, 0.102, 0.012, 28, 1, true, Math.PI * 0.6, Math.PI * 0.8),
      standard(0xffffff, 0.35, 0, { side: THREE.DoubleSide }),
    );
    frame.position.set(0, 0.03, -0.012);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.101, 0.098, 0.045, 28, 1, true, Math.PI * 0.62, Math.PI * 0.76),
      standard(0x3b2bd8, 0.12, 1, {
        side: THREE.DoubleSide,
        emissive: 0x1a0f5c,
        emissiveIntensity: 0.4,
        envMapIntensity: 2,
      }),
    );
    lens.position.set(0, 0.002, -0.014);
    // Mouth: a thin line that opens as the effort climbs (breathing hard on intervals).
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), standard(0x3a1a1a, 0.7));
    mouth.scale.set(1.2, 0.25, 0.5);
    mouth.position.set(0, -0.062, -0.088);
    this.head.add(
      skull,
      jaw,
      nose,
      ...ears,
      helmet,
      ...vents,
      stripe,
      ...straps,
      frame,
      lens,
      mouth,
    );
    return mouth;
  }

  protected override onLeg(
    i: number,
    _hip: THREE.Vector3,
    knee: THREE.Vector3,
    ankle: THREE.Vector3,
  ): void {
    this.knees[i].position.copy(knee);
    const up = knee.clone().sub(ankle).normalize().multiplyScalar(0.1).add(ankle);
    this.socks[i].point(ankle, up);
  }

  /**
   * Body language: stands and rocks the bike on climbs steeper than ~7% ("en danseuse"),
   * tucks low with the pedals level when freewheeling downhill, digs in (lower, elbows bent,
   * shoulders working, breathing hard) above target and sits up easy below it.
   */
  pose(input: RiderPose): void {
    const dt = input.dt;
    this.effort = THREE.MathUtils.damp(this.effort, input.effort ?? 1, 2, dt);
    const e = THREE.MathUtils.clamp(this.effort, 0, 1.6);
    const descending = input.gradient < -0.025 && (e < 0.4 || input.speed > 12);
    this.coast = THREE.MathUtils.damp(this.coast, descending ? 1 : 0, 3, dt);
    const tuck = (this.tuck = THREE.MathUtils.damp(this.tuck, descending ? 1 : 0, 2.5, dt));
    const stopped = this.spin(input);
    const climbing = input.gradient > 0.07 && !stopped && !descending;
    this.stand = THREE.MathUtils.damp(this.stand, climbing ? 1 : 0, 4, dt);
    const s = this.stand;
    const sway = Math.sin(this.crank);
    // Above target the shoulders start to work with each pedal stroke.
    const dig = Math.max(0, e - 0.95) * (1 - tuck);
    const easy = Math.max(0, 0.8 - e) * (1 - tuck);
    this.hip.set(
      sway * (0.006 + dig * 0.01) * (1 - s),
      1.0 + s * 0.17,
      0.27 - s * 0.2 + tuck * 0.03,
    );
    this.shoulder.set(
      sway * (0.02 * s + dig * 0.03),
      1.36 + s * 0.06 - tuck * 0.15 - dig * 0.05 + easy * 0.06 + Math.sin(input.time * 2.4) * 0.004,
      -0.22 - s * 0.1 - tuck * 0.1 - dig * 0.05 + easy * 0.05,
    );
    const g = this.bike.geometry.grip;
    // In the tuck the hands move down to the drops.
    const gy = g.y - tuck * 0.11;
    const gz = g.z + tuck * 0.06;
    this.handTargets[0].set(g.x - tuck * 0.02, gy, gz);
    this.handTargets[1].set(-g.x + tuck * 0.02, gy, gz);
    this.root.rotation.z = s * sway * 0.13;
    this.solveBody();

    // Breathing: faster and deeper with effort, the mouth opens when it gets hard.
    this.breath += dt * Math.PI * 2 * (0.25 + e * 0.4);
    const chest = Math.sin(this.breath);
    const depth = 0.012 + Math.max(0, e - 0.7) * 0.03;
    this.torso.mesh.scale.set(1 + chest * depth, 1, 1 + chest * depth * 1.3);
    const open = THREE.MathUtils.clamp((e - 0.85) * 2.5, 0, 1) * (0.6 + 0.4 * chest);
    this.mouth.scale.set(1.2 - open * 0.3, 0.25 + open * 0.75, 0.5);

    const glance = (input.glance ?? 0) * (1 - s) * (1 - tuck);
    // Head up to see the road: more so when low on the bike.
    this.head.rotation.set(
      -0.15 - s * 0.1 - tuck * 0.25 - dig * 0.1,
      glance * 0.55,
      -this.root.rotation.z * 0.6,
    );
  }
}

export interface GrandmaPose extends PoseInput {
  rocket: number;
  /** Riding ahead: she looks back over her shoulder and waves you on. */
  waving: boolean;
  /** Side by side: she turns to you while she talks, with a little nod. */
  chatting: boolean;
  selfie: boolean;
  hasBaguette: boolean;
  catInBasket: boolean;
}

export class GrandmaRig extends BikeRig {
  /** Rocket exhaust puffs live in world space: add this group to the scene. */
  readonly smoke = new THREE.Group();
  protected readonly neckOffset = v3(0, 0.1, -0.03);
  private readonly skirt: THREE.Mesh;
  private readonly knees: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly phone: THREE.Mesh;
  private readonly baguette: THREE.Mesh;
  private readonly cat: THREE.Group;
  private readonly flames: THREE.Group[] = [];
  private readonly nozzles: THREE.Object3D[] = [];
  private readonly puffs: { mesh: THREE.Sprite; age: number }[] = [];
  private puffTimer = 0;
  private nextPuff = 0;
  private readonly tmp = new THREE.Vector3();
  private smile!: THREE.Mesh;
  private wow!: THREE.Mesh;
  private skirtFlutter = 0;

  constructor() {
    const skin = skinMaterial(0xf0c8a8);
    // Sheer tights with a little shine, and a fuzzy wool cardigan whose knit has relief.
    const tights = fabric(0xa8876c, 0.55, { color: 0xe8c8b0, amount: 0.5, roughness: 0.3 });
    const knit = knitTexture('#e7799f', '#f6a7c3');
    const cardigan = fabric(
      0xffffff,
      0.95,
      { color: 0xffd6e6, amount: 0.9, roughness: 0.85 },
      { map: knit, bumpMap: knit, bumpScale: 1.5 },
    );
    const shoes = standard(0x1d1a1a, 0.35, 0.1);
    const bike = dutchBike(
      bikeMaterials(0x2f6f5a, 0x7a4a2a, 0.4),
      standard(0xffffff, 0.9, 0, { map: wickerTexture() }),
    );
    super(
      bike,
      { thigh: 0.44, shin: 0.44, upperArm: 0.29, forearm: 0.28, hipHalf: 0.1, shoulderHalf: 0.165 },
      {
        thigh: tights,
        shin: tights,
        upperArm: cardigan,
        forearm: cardigan,
        torso: cardigan,
        skin,
        shoe: shoes,
        glove: skin,
      },
      0.32,
      0.145,
      { thigh: [0.078, 0.055], shin: [0.052, 0.035] },
      // Grandma's shape: rounder in the middle, narrower shoulders.
      { chest: 0.95, waist: 1.05 },
    );
    this.armPoles[0].set(1, -0.6, 0.3);
    this.armPoles[1].set(-1, -0.6, 0.3);

    // Pleated skirt draped over the thighs.
    const profile = [
      [0.15, 0],
      [0.19, -0.08],
      [0.25, -0.22],
      [0.31, -0.38],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    this.skirt = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 28),
      fabric(
        0x6b3f8f,
        0.85,
        { color: 0xc9a6e8, amount: 0.6, roughness: 0.7 },
        { side: THREE.DoubleSide },
      ),
    );
    this.root.add(this.skirt);
    const buttons = [0.08, 0.16, 0.24].map((y) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), standard(0xf5f0e0, 0.3));
      b.position.set(0, y, -0.12);
      return b;
    });
    this.torso.mesh.add(...buttons);
    const pearls = new THREE.Mesh(
      new THREE.TorusGeometry(0.085, 0.011, 8, 24),
      standard(0xfbf8ee, 0.2, 0.1),
    );
    pearls.rotation.x = Math.PI / 2 - 0.3;
    pearls.position.set(0, -0.06, 0);
    this.head.add(pearls);
    this.buildHead(skin);

    // Basket contents.
    this.baguette = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.035, 0.5, 4, 10),
      standard(0xd9a35a, 0.7),
    );
    this.baguette.position.set(0.09, 0.14, 0.02);
    this.baguette.rotation.x = 0.45;
    this.cat = this.buildCat();
    const bouquet = new THREE.Group();
    [0xe53e3e, 0xecc94b, 0xed64a6].forEach((c, i) => {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.22, 5),
        standard(0x3f7f2c, 0.8),
      );
      stem.position.set(0.02 + i * 0.04, 0.06, 0.06);
      stem.rotation.z = (i - 1) * 0.15;
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), standard(c, 0.6));
      bloom.scale.y = 1.3;
      bloom.position.set(0.02 + i * 0.04 + (i - 1) * 0.02, 0.18, 0.06);
      bouquet.add(stem, bloom);
    });
    bike.basket.add(this.baguette, this.cat, bouquet);

    this.phone = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.14, 0.012),
      standard(0x111111, 0.2, 0.5, { emissive: 0x3355ff, emissiveIntensity: 0.8 }),
    );
    this.phone.visible = false;
    this.root.add(this.phone);

    this.buildRockets(bike.rack);
  }

  private buildHead(skin: THREE.Material): void {
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 22, 16), skin);
    skull.scale.set(0.95, 1.02, 1);
    const hairMat = standard(0xe9e6e0, 0.95);
    const curls: THREE.Mesh[] = [];
    const curlGeo = new THREE.SphereGeometry(0.042, 10, 8);
    for (let ring = 0; ring < 3; ring++) {
      const n = [9, 7, 3][ring];
      const theta = [1.15, 0.7, 0.25][ring];
      for (let k = 0; k < n; k++) {
        const phi = (k / n) * Math.PI * 2 + ring;
        // Skip the face.
        if (ring === 0 && Math.cos(phi) < -0.35) continue;
        const c = new THREE.Mesh(curlGeo, hairMat);
        c.position.set(
          Math.sin(theta) * Math.sin(phi) * 0.1,
          Math.cos(theta) * 0.1 + 0.01,
          -Math.sin(theta) * Math.cos(phi) * 0.1 * -1,
        );
        curls.push(c);
      }
    }
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), hairMat);
    bun.position.set(0, 0.1, 0.07);
    const dark = standard(0x1a1a1a, 0.3);
    const gold = standard(0xc9a54a, 0.25, 1);
    const pink = standard(0xf08a9a, 0.7);
    const face: THREE.Object3D[] = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), dark);
      eye.position.set(s * 0.036, 0.018, -0.095);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 18), gold);
      rim.position.set(s * 0.037, 0.018, -0.104);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), pink);
      cheek.scale.set(1, 0.6, 0.4);
      cheek.position.set(s * 0.058, -0.022, -0.082);
      face.push(eye, rim, cheek);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.016, 5), gold);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.02, -0.106);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), skin);
    nose.position.set(0, -0.002, -0.106);
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.004, 6, 16, Math.PI),
      standard(0x9b3b4a, 0.5),
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.035, -0.094);
    // "Wheee!": a round open mouth while the rockets are lit.
    const wow = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), standard(0x5a1f2a, 0.6));
    wow.scale.set(0.9, 1.2, 0.5);
    wow.position.set(0, -0.04, -0.092);
    wow.visible = false;
    this.smile = smile;
    this.wow = wow;
    this.head.add(skull, ...curls, bun, ...face, bridge, nose, smile, wow);
  }

  private buildCat(): THREE.Group {
    const cat = new THREE.Group();
    const fur = standard(0xf08c2a, 0.9);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), fur);
    head.scale.set(1.1, 0.95, 1);
    const ears = [-1, 1].map((s) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 6), fur);
      ear.position.set(s * 0.045, 0.07, 0);
      ear.rotation.z = -s * 0.25;
      return ear;
    });
    const eyes = [-1, 1].map((s) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), standard(0x2a6b2a, 0.2));
      eye.position.set(s * 0.028, 0.01, -0.068);
      return eye;
    });
    cat.add(head, ...ears, ...eyes);
    cat.position.set(-0.08, 0.13, 0);
    return cat;
  }

  private buildRockets(rack: THREE.Group): void {
    const body = standard(0xc9d1d9, 0.25, 0.9);
    const red = standard(0xd62f2f, 0.4, 0.2);
    for (const s of [-1, 1]) {
      const rocket = new THREE.Group();
      rocket.position.set(s * 0.12, 0.09, 0.02);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.56, 18), body);
      tube.rotation.x = Math.PI / 2;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 18), red);
      nose.rotation.x = -Math.PI / 2;
      nose.position.z = -0.37;
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.06, 0.07, 14),
        standard(0x2a2a2a, 0.4, 0.8),
      );
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = 0.31;
      for (let f = 0; f < 3; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.09, 0.12), red);
        const a = (f / 3) * Math.PI * 2;
        fin.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.22);
        fin.rotation.z = a - Math.PI / 2;
        rocket.add(fin);
      }
      const flame = new THREE.Group();
      flame.position.z = 0.34;
      const outer = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, 0.7, 16, 1, true).translate(0, 0.35, 0).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xff6a00,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const core = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.4, 12, 1, true).translate(0, 0.2, 0).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xfff2b0,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      flame.add(outer, core);
      const anchor = new THREE.Object3D();
      anchor.position.z = 0.4;
      rocket.add(tube, nose, nozzle, flame, anchor);
      rack.add(rocket);
      this.flames.push(flame);
      this.nozzles.push(anchor);
    }
    const puffTexture = shadowTexture();
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color: 0xe8e4de,
          alphaMap: puffTexture,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
      );
      mesh.visible = false;
      this.smoke.add(mesh);
      this.puffs.push({ mesh, age: Infinity });
    }
  }

  protected override onLeg(i: number, _hip: THREE.Vector3, knee: THREE.Vector3): void {
    this.knees[i].copy(knee);
  }

  /** Upright Dutch bike, big gear: an unhurried 55-75 rpm. */
  protected override naturalCadence(input: PoseInput): number {
    return Math.min(75, 50 + input.speed * 3) - Math.max(0, input.gradient) * 90;
  }

  pose(input: GrandmaPose): void {
    // On rockets she takes her feet off the pedals and stretches her legs out in front.
    const lifted = input.rocket > 0.5 ? 1 : 0;
    this.feetUp = THREE.MathUtils.damp(this.feetUp, lifted, 3, input.dt);
    this.coast = this.feetUp;
    this.liftedFoot.set(0.2, 0.62 + Math.sin(input.time * 5) * 0.03, -0.58);
    this.spin(input);
    this.smile.visible = this.feetUp < 0.5;
    this.wow.visible = !this.smile.visible;
    const shake = input.rocket > 0.5 ? Math.sin(input.time * 50) * 0.01 : 0;
    const bob = Math.sin(this.crank * 2) * 0.006;
    this.hip.set(0, 1.03 + bob, 0.33);
    this.shoulder.set(0, 1.49 + bob + shake, 0.16);
    const g = this.bike.geometry.grip;
    this.handTargets[0].set(g.x, g.y, g.z);
    // You ride on her right: she waves with her right hand, selfies with her left.
    this.handTargets[1].set(-g.x, g.y, g.z);
    if (input.selfie) {
      this.handTargets[1].set(-0.32, 1.82, 0.42);
    } else if (input.waving) {
      this.handTargets[0].set(0.42 + Math.sin(input.time * 9) * 0.06, 1.92, 0.12);
    }
    this.solveBody();

    // Skirt hangs from the waist towards the knees.
    const mid = this.tmp.copy(this.knees[0]).add(this.knees[1]).multiplyScalar(0.5);
    this.skirt.position.copy(this.hip).add(v3(0, 0.06, 0));
    // The hem flutters in the wind of her speed (a lot more on rockets).
    this.skirtFlutter += input.dt * (6 + input.speed * 1.2);
    const flutter = Math.min(1, input.speed / 9) * 0.035 + input.rocket * 0.06;
    this.skirt.scale.set(
      1 + Math.sin(this.skirtFlutter) * flutter,
      1 - input.rocket * 0.08,
      1 + Math.sin(this.skirtFlutter * 1.3 + 1) * flutter,
    );
    this.skirt.quaternion.setFromUnitVectors(
      v3(0, -1, 0),
      mid
        .sub(this.skirt.position)
        .normalize()
        .lerp(v3(0, -1, 0), 0.35)
        .normalize(),
    );

    const nod = input.chatting ? Math.max(0, Math.sin(input.time * 3.1)) * 0.08 : 0;
    const yaw = input.selfie
      ? 0.9
      : input.waving
        ? -1.25
        : input.chatting
          ? -0.5 + Math.sin(input.time * 1.3) * 0.12
          : Math.sin(input.time * 0.7) * 0.12;
    this.head.rotation.set(0.05 + nod, yaw, 0);
    this.phone.visible = input.selfie;
    if (input.selfie) {
      this.phone.position.copy(this.hands[1].position).add(v3(0, 0.05, -0.02));
      this.phone.lookAt(this.root.localToWorld(this.head.position.clone()));
    }
    this.baguette.visible = input.hasBaguette;
    this.cat.visible = input.catInBasket;
    this.cat.position.y = 0.13 + Math.max(0, Math.sin(input.time * 2.3)) * 0.04;
    this.cat.rotation.y = Math.sin(input.time * 0.9) * 0.5;

    const flicker = 0.8 + Math.sin(input.time * 45) * 0.12 + Math.sin(input.time * 71) * 0.08;
    this.flames.forEach((f) => {
      f.visible = input.rocket > 0.05;
      f.scale.set(0.7 + input.rocket * 0.5, 0.7 + input.rocket * 0.5, input.rocket * flicker * 1.8);
    });
    this.updateSmoke(input);
  }

  private updateSmoke(input: GrandmaPose): void {
    this.puffTimer += input.dt;
    if (input.rocket > 0.25 && this.puffTimer >= 0.05) {
      this.puffTimer = 0;
      const p = this.puffs[this.nextPuff];
      this.nextPuff = (this.nextPuff + 1) % this.puffs.length;
      this.nozzles[this.nextPuff % 2].getWorldPosition(p.mesh.position);
      p.age = 0;
      p.mesh.visible = true;
    }
    for (const p of this.puffs) {
      if (!p.mesh.visible) continue;
      p.age += input.dt;
      const t = p.age / 1.4;
      if (t >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.y += input.dt * 0.5;
      p.mesh.scale.setScalar(0.25 + t * 1.6);
      p.mesh.material.opacity = 0.55 * (1 - t) * (1 - t);
    }
  }
}
