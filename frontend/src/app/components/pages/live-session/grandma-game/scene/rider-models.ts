import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { OutfitId } from '../engine/cookie-jar';
import {
  bibTexture,
  blobShadow,
  fabric,
  kitTexture,
  knitTexture,
  skinMaterial,
  solveTwoBone,
  wickerTexture,
} from './avatar-parts';
import { BuiltBike, dutchBike, Materials, roadBike, standard, v3 } from './bike-builder';
import { BodyShape, bodyParts, Clothing } from './human/body-parts';
import { FaceSpec, SculptedHead, sculptHead } from './human/head-sculpt';
import { BONE_NAMES, BonePose, SkinnedBody } from './human/skinned-body';
import { leopardTexture } from './outfit-textures';
import { softShadow } from './surface-textures';

/**
 * Animated cyclists. Each rig is a detailed bike plus one seamless skinned body (hips,
 * waist, ribcage, quads, calves, deltoids lofted from anatomical sections) with a sculpted
 * face. Legs and arms are solved with two-bone IK every frame, so the knees follow the
 * pedals and the hands stay on the bars; the joints then drive the skeleton. Forward is -Z,
 * up is +Y, origin on the ground between the wheels.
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
  /** From the base of the neck (between the shoulders) to the base of the skull. */
  neckOffset: THREE.Vector3;
}

const KNEE_POLE = v3(0.08, 0.45, -1);
const HAND_LENGTH = 0.095;
/** Default hand direction, wrist to knuckles: forward over the bars, a touch down. */
const HAND_FORWARD = v3(0, -0.25, -1).normalize();
const shadowTexture = (() => {
  let t: THREE.Texture | undefined;
  return () => (t ??= softShadow());
})();

export abstract class BikeRig {
  readonly root = new THREE.Group();
  protected readonly bike: BuiltBike;
  protected crank = Math.PI / 2;
  protected body!: SkinnedBody;
  protected face!: SculptedHead;
  /** Skull holder on the head bone: rotate it to turn or nod the head. */
  protected readonly head = new THREE.Group();
  protected readonly hip = new THREE.Vector3();
  protected readonly shoulder = new THREE.Vector3();
  protected readonly handTargets = [new THREE.Vector3(), new THREE.Vector3()];
  /** Wrist to knuckles, per hand (forward over the bars unless waving). */
  protected readonly handDirs = [HAND_FORWARD.clone(), HAND_FORWARD.clone()];
  /** 0..1: feet leave the pedals and stretch forward (grandma on rockets). */
  protected feetUp = 0;
  /** Where lifted feet go (right side; left is mirrored). */
  protected readonly liftedFoot = v3(0.2, 0.6, -0.55);
  /** 0..1 coasting: the cranks stop with the pedals level. */
  protected coast = 0;
  protected readonly armPoles = [v3(1, -0.4, 0.6), v3(-1, -0.4, 0.6)];
  protected readonly joints = Object.fromEntries(
    BONE_NAMES.map((n) => [n, { from: new THREE.Vector3(), to: new THREE.Vector3() }]),
  ) as BonePose;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly joint = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private blinkIn = 1.5 + Math.random() * 3;
  private blinkT = 1;

  protected constructor(
    bike: BuiltBike,
    protected readonly spec: BodySpec,
  ) {
    this.bike = bike;
    this.root.add(bike.root, blobShadow(shadowTexture()));
  }

  /**
   * Builds the skinned body in the pose the subclass has set (hip, shoulder, hands): the
   * riding position, so the skin deforms least where riders spend their time.
   */
  protected buildBody(
    shape: BodyShape,
    clothes: Clothing,
    slots: Record<string, THREE.Material>,
    face: FaceSpec,
    faceMaterial: (vertexColors: boolean) => THREE.Material,
  ): void {
    this.solveJoints();
    this.body = new SkinnedBody(this.root, this.joints, bodyParts(shape, clothes), slots);
    // Skull centre sits above and in front of the top of the neck.
    this.head.position.set(0, 0.058, -0.022);
    this.body.bones.head.add(this.head);
    this.face = sculptHead(face, faceMaterial);
    this.head.add(this.face.group);
    this.crank = Math.random() * Math.PI * 2;
  }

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

  /** Eyes blink every few seconds. */
  protected blink(dt: number): void {
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) {
      this.blinkT = 0;
      this.blinkIn = 2 + Math.random() * 4;
    }
    this.blinkT += dt;
    this.face.blink(this.blinkT < 0.16 ? Math.sin((this.blinkT / 0.16) * Math.PI) : 0);
  }

  /** Solves the joints from the hip/shoulder/hand targets and poses the skeleton. */
  protected solveBody(): void {
    this.solveJoints();
    this.body.pose(this.joints);
  }

  private solveJoints(): void {
    const j = this.joints;
    const g = this.bike.geometry;
    const { thigh, shin, upperArm, forearm, hipHalf, shoulderHalf, neckOffset } = this.spec;

    // Spine: hips to the base of the neck, gently rounded towards the back.
    const d = this.a.subVectors(this.shoulder, this.hip);
    const back = this.b.set(0, -d.z, d.y).normalize();
    j.pelvis.from.copy(this.hip);
    j.pelvis.to.lerpVectors(this.hip, this.shoulder, 0.42).addScaledVector(back, 0.03);
    j.chest.from.copy(j.pelvis.to);
    j.chest.to.copy(this.shoulder);
    j.neck.from.copy(this.shoulder).y += 0.02;
    j.neck.to.copy(this.shoulder).add(neckOffset);
    j.head.from.copy(j.neck.to);
    j.head.to.copy(j.neck.to).y += 0.2;

    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const thighJ = i === 0 ? j.thighR : j.thighL;
      const shinJ = i === 0 ? j.shinR : j.shinL;
      const footJ = i === 0 ? j.footR : j.footL;
      const upperJ = i === 0 ? j.upperArmR : j.upperArmL;
      const foreJ = i === 0 ? j.forearmR : j.forearmL;
      const handJ = i === 0 ? j.handR : j.handL;

      // Legs: the foot rides the pedal (heel dropping and lifting through the stroke).
      const angle = this.crank + (i === 0 ? 0 : Math.PI);
      const pedal = this.a.set(
        s * 0.11,
        g.bb.y + g.crank * Math.cos(angle),
        g.bb.z - g.crank * Math.sin(angle),
      );
      const ankling = Math.sin(angle) * 0.22 * (1 - this.feetUp);
      const ankle = rotateX(this.b.set(0, 0.075, 0.055), ankling).add(pedal);
      const toe = rotateX(this.c.set(0, 0.02, -0.085), ankling).add(pedal);
      if (this.feetUp > 0) {
        const lifted = this.joint.set(s * this.liftedFoot.x, this.liftedFoot.y, this.liftedFoot.z);
        ankle.lerp(lifted, this.feetUp);
        toe.lerp(lifted.add(this.end.set(0, 0.07, -0.12)), this.feetUp);
      }
      thighJ.from.set(this.hip.x + s * hipHalf, this.hip.y, this.hip.z);
      solveTwoBone(thighJ.from, ankle, thigh, shin, KNEE_POLE, this.joint, this.end);
      thighJ.to.copy(this.joint);
      shinJ.from.copy(this.joint);
      shinJ.to.copy(this.end);
      footJ.from.copy(this.end);
      // When the leg cannot reach, the foot follows the ankle.
      footJ.to.copy(toe).add(this.end).sub(ankle);

      // Arms: wrist behind the grip, knuckles over it.
      const dir = this.handDirs[i];
      const wrist = this.b.copy(this.handTargets[i]).addScaledVector(dir, -0.06);
      upperJ.from.set(
        this.shoulder.x + s * shoulderHalf,
        this.shoulder.y - 0.035,
        this.shoulder.z + 0.02,
      );
      solveTwoBone(upperJ.from, wrist, upperArm, forearm, this.armPoles[i], this.joint, this.end);
      upperJ.to.copy(this.joint);
      foreJ.from.copy(this.joint);
      foreJ.to.copy(this.end);
      handJ.from.copy(this.end);
      handJ.to.copy(this.end).addScaledVector(dir, HAND_LENGTH);
    }
  }

  abstract pose(input: PoseInput): void;
}

/** Silver perm: a cap of small tight curls merged into one mesh (one draw call). */
function permGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cap = new THREE.SphereGeometry(0.084, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  cap.scale(0.98, 1.05, 1.12).translate(0, 0.018, 0.008);
  parts.push(cap);
  const rings = [
    [1.62, 16],
    [1.35, 16],
    [1.05, 14],
    [0.75, 11],
    [0.45, 7],
    [0.15, 2],
  ];
  rings.forEach(([theta, n], ring) => {
    for (let k = 0; k < n; k++) {
      const phi = (k / n) * Math.PI * 2 + ring * 0.7;
      // Leave the face clear (front is -Z): a fringe of curls only above the brow.
      if (theta > 1 && Math.cos(phi) > 0.5) continue;
      const r = 0.094 + ((k * 7 + ring * 3) % 5) * 0.002;
      const curl = new THREE.SphereGeometry(0.024 + (ring % 2) * 0.004, 8, 6);
      curl.translate(
        Math.sin(theta) * Math.sin(phi) * r * 0.86,
        Math.cos(theta) * r + 0.016,
        -Math.sin(theta) * Math.cos(phi) * r + 0.008,
      );
      parts.push(curl);
    }
  });
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  parts.forEach((g) => g.dispose());
  return merged;
}

/** A string of pearls round the base of the neck (one merged mesh). */
function pearlNecklace(): THREE.Mesh {
  const beads: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    // Hangs lower at the front (-Z) than at the back.
    const drop = Math.max(0, -Math.cos(a)) * 0.03;
    beads.push(
      new THREE.SphereGeometry(0.0085, 8, 6).translate(
        Math.sin(a) * 0.064,
        0.012 - drop,
        Math.cos(a) * 0.06 - 0.008,
      ),
    );
  }
  const geo = mergeGeometries(beads);
  beads.forEach((g) => g.dispose());
  return new THREE.Mesh(geo, standard(0xfbf8ee, 0.18, 0.1));
}

function rotateX(v: THREE.Vector3, angle: number): THREE.Vector3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return v.set(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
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

/** The face is coloured per vertex (lips, cheeks, brows) on a white base. */
function faceMaterials(skinColor: number) {
  const skin = skinMaterial(skinColor);
  const painted = skinMaterial(0xffffff);
  painted.vertexColors = true;
  return { skin, face: (vertexColors: boolean) => (vertexColors ? painted : skin) };
}

export interface RiderPose extends PoseInput {
  /** -1..1: turn the head towards a companion on the left (+) or right (-). */
  glance?: number;
}

const RIDER_SHAPE: BodyShape = {
  girth: 1,
  hips: 0.94,
  waist: 0.88,
  chest: 1.04,
  shoulders: 1.08,
  muscle: 1.1,
};
const RIDER_CLOTHES: Clothing = {
  shortsTo: 0.72,
  sleeveTo: 0.62,
  sockHeight: 0.26,
  gloves: true,
  legs: 'skin',
};
const RIDER_FACE: FaceSpec = {
  skin: 0xd29a72,
  lips: 0xa8645a,
  blush: 0.35,
  brows: 0x3a2a1e,
  iris: 0x46627e,
  age: 0,
  scale: 1,
};

export class RiderRig extends BikeRig {
  private readonly mouth: THREE.Mesh;
  private stand = 0;
  private tuck = 0;
  private effort = 1;
  private breath = 0;

  constructor() {
    super(
      roadBike({ ...bikeMaterials(0x15171c, 0xff7a1a, 0.5), paint: standard(0x15171c, 0.5, 0.5) }),
      {
        thigh: 0.45,
        shin: 0.45,
        upperArm: 0.3,
        forearm: 0.28,
        hipHalf: 0.09,
        shoulderHalf: 0.17,
        neckOffset: v3(0, 0.09, -0.08),
      },
    );
    const { skin, face } = faceMaterials(RIDER_FACE.skin);
    // Lycra: dark bibs with a cool sheen, the jersey with a sheen of its own colour.
    const bibs = fabric(0x111318, 0.5, { color: 0x8a94a8, amount: 0.6, roughness: 0.35 });
    const jersey = fabric(
      0xffffff,
      0.6,
      { color: 0xffc08a, amount: 0.45, roughness: 0.4 },
      { map: kitTexture('#1a2233', '#ff8a1f', '#e2471b') },
    );
    const hem = fabric(0xc8421a, 0.6, { color: 0xffc08a, amount: 0.45, roughness: 0.4 });
    const sleeve = fabric(0x1a2233, 0.6, { color: 0x6c7ea0, amount: 0.5, roughness: 0.4 });
    const white = standard(0xf2f2ef, 0.45);
    this.restPose();
    this.buildBody(
      RIDER_SHAPE,
      RIDER_CLOTHES,
      {
        top: jersey,
        hem,
        bottom: bibs,
        sleeve,
        skin,
        legwear: skin,
        sock: white,
        shoe: standard(0xf5f6f7, 0.35, 0.05),
        glove: bibs,
      },
      RIDER_FACE,
      face,
    );
    this.dressTorso();
    this.dressShoes();
    this.mouth = this.dressHead();
  }

  private restPose(): void {
    const g = this.bike.geometry.grip;
    this.hip.set(0, 1.0, 0.27);
    this.shoulder.set(0, 1.36, -0.22);
    this.handTargets[0].set(g.x, g.y, g.z);
    this.handTargets[1].set(-g.x, g.y, g.z);
  }

  /** Bib number and the three rear pockets, on the back of the jersey. */
  private dressTorso(): void {
    const chest = this.body.bones.chest;
    const len = this.body.length('chest');
    const bib = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.11),
      standard(0xffffff, 0.7, 0, { map: bibTexture('KOVAL', '42', '#e2471b') }),
    );
    bib.position.set(0, 0.5 * len, 0.112);
    const pocketMat = standard(0xd93f17, 0.6);
    const pockets = [-1, 0, 1].map((i) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.01), pocketMat);
      p.position.set(i * 0.08, 0.1 * len, 0.092 - Math.abs(i) * 0.02);
      p.rotation.y = -i * 0.35;
      return p;
    });
    chest.add(bib, ...pockets);
  }

  /** Carbon soles and a retention dial on the white road shoes (foot frame: Y fwd, Z up). */
  private dressShoes(): void {
    const sole = standard(0x1b1d22, 0.35, 0.4);
    const dial = standard(0xff7a1a, 0.4, 0.2);
    const len = this.body.length('footR');
    for (const foot of [this.body.bones.footR, this.body.bones.footL]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.082, len * 1.45, 0.014), sole);
      s.position.set(0, len * 0.4, -0.04);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), dial);
      d.position.set(0, len * 0.05, 0.05);
      d.rotation.x = Math.PI / 2;
      foot.add(s, d);
    }
  }

  /** Vented road helmet with straps, mirrored wrap-around shades, and a mouth that opens. */
  private dressHead(): THREE.Mesh {
    const shell = standard(0xf5f6f7, 0.3, 0.15);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      shell,
    );
    helmet.scale.set(0.9, 0.95, 1.2);
    helmet.position.set(0, 0.032, 0.008);
    helmet.rotation.x = 0.16;
    const vent = standard(0x15171c, 0.6);
    const vents = [-0.05, 0, 0.05].map((x) => {
      const v = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.1, 4, 8), vent);
      v.rotation.x = Math.PI / 2 + 0.1;
      v.scale.set(1, 1, 0.55);
      v.position.set(x, 0.132 - Math.abs(x) * 0.45, 0.0);
      return v;
    });
    const stripe = new THREE.Mesh(
      new THREE.SphereGeometry(0.112, 28, 12, Math.PI * 0.94, Math.PI * 0.12, 0, Math.PI * 0.5),
      standard(0xff7a1a, 0.4),
    );
    stripe.scale.copy(helmet.scale);
    stripe.position.copy(helmet.position);
    stripe.rotation.copy(helmet.rotation);
    const strapMat = standard(0x15171c, 0.7);
    const straps = [-1, 1].map((s) => {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 5), strapMat);
      strap.position.set(s * 0.072, -0.045, -0.012);
      strap.rotation.set(0.25, 0, s * 0.08);
      return strap;
    });

    const frame = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106, 0.106, 0.012, 28, 1, true, Math.PI * 0.6, Math.PI * 0.8),
      standard(0xffffff, 0.35, 0, { side: THREE.DoubleSide }),
    );
    frame.position.set(0, 0.036, 0.004);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.104, 0.1, 0.034, 28, 1, true, Math.PI * 0.64, Math.PI * 0.72),
      standard(0x2a2f7a, 0.1, 1, {
        side: THREE.DoubleSide,
        emissive: 0x241248,
        emissiveIntensity: 0.25,
        envMapIntensity: 2,
      }),
    );
    lens.position.set(0, 0.016, 0.002);
    lens.scale.set(0.82, 1, 1);
    frame.scale.set(0.82, 1, 1);
    // Mouth: a dark line between the lips that opens as the effort climbs.
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), standard(0x3a1a1a, 0.7));
    mouth.position.set(0, -0.051, -0.088);
    this.head.add(helmet, ...vents, stripe, ...straps, frame, lens, mouth);
    return mouth;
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
    this.body.bones.chest.scale.set(1 + chest * depth, 1, 1 + chest * depth * 1.3);
    const open = THREE.MathUtils.clamp((e - 0.85) * 2.5, 0, 1) * (0.6 + 0.4 * chest);
    this.mouth.scale.set(1.25 - open * 0.3, 0.12 + open * 0.75, 0.35);
    this.blink(dt);

    const glance = (input.glance ?? 0) * (1 - s) * (1 - tuck);
    // Head up to see the road: more so when low on the bike.
    this.head.rotation.set(
      -0.12 - s * 0.1 - tuck * 0.25 - dig * 0.1,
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

const GRANDMA_SHAPE: BodyShape = {
  girth: 1.03,
  hips: 1.12,
  waist: 1.2,
  chest: 1.1,
  shoulders: 0.94,
  muscle: 0.86,
};
const GRANDMA_CLOTHES: Clothing = {
  shortsTo: 0.55,
  sleeveTo: 1.92,
  sockHeight: 0,
  gloves: false,
  legs: 'legwear',
};
const GRANDMA_FACE: FaceSpec = {
  skin: 0xf0c8a8,
  lips: 0xc25a68,
  blush: 0.9,
  brows: 0x9d958c,
  iris: 0x5d7f5a,
  age: 1,
  scale: 0.97,
};
/** Cardigan slots: re-dressed when the leopard cardigan is unlocked. */
const CARDIGAN_SLOTS = ['top', 'hem', 'sleeve'];

export class GrandmaRig extends BikeRig {
  /** Rocket exhaust puffs live in world space: add this group to the scene. */
  readonly smoke = new THREE.Group();
  private readonly skirt: THREE.Mesh;
  private readonly phone: THREE.Mesh;
  private readonly baguette: THREE.Mesh;
  private readonly cat: THREE.Group;
  private readonly flames: THREE.Group[] = [];
  private readonly nozzles: THREE.Object3D[] = [];
  private readonly puffs: { mesh: THREE.Sprite; age: number }[] = [];
  private readonly slotNames: string[];
  private readonly cardigan: THREE.Material;
  private readonly leopard: THREE.Material;
  private readonly paint: THREE.Material;
  private readonly gold = standard(0xd9a92e, 0.22, 1);
  private readonly paintedParts: THREE.Mesh[] = [];
  private readonly flowerHelmet: THREE.Group;
  private readonly bun: THREE.Mesh;
  private puffTimer = 0;
  private nextPuff = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private wow!: THREE.Mesh;
  private skirtFlutter = 0;

  constructor() {
    const materials = bikeMaterials(0x2f6f5a, 0x7a4a2a, 0.4);
    const bike = dutchBike(materials, standard(0xffffff, 0.9, 0, { map: wickerTexture() }));
    super(bike, {
      thigh: 0.44,
      shin: 0.44,
      upperArm: 0.29,
      forearm: 0.27,
      hipHalf: 0.1,
      shoulderHalf: 0.16,
      neckOffset: v3(0, 0.085, -0.035),
    });
    this.paint = materials.paint;
    bike.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === this.paint) this.paintedParts.push(o);
    });
    this.armPoles[0].set(1, -0.6, 0.3);
    this.armPoles[1].set(-1, -0.6, 0.3);

    const { skin, face } = faceMaterials(GRANDMA_FACE.skin);
    // Sheer tights with a little shine, and a fuzzy wool cardigan whose knit has relief.
    const tights = fabric(0xa8876c, 0.55, { color: 0xe8c8b0, amount: 0.5, roughness: 0.3 });
    const knit = knitTexture('#e7799f', '#f6a7c3');
    const wool = { color: 0xffd6e6, amount: 0.9, roughness: 0.85 };
    this.cardigan = fabric(0xffffff, 0.95, wool, { map: knit, bumpMap: knit, bumpScale: 1.5 });
    this.leopard = fabric(0xffffff, 0.9, wool, {
      map: leopardTexture(),
      bumpMap: knit,
      bumpScale: 1,
    });
    const skirtFabric = fabric(
      0x6b3f8f,
      0.85,
      { color: 0xc9a6e8, amount: 0.6, roughness: 0.7 },
      { side: THREE.DoubleSide },
    );
    const slots: Record<string, THREE.Material> = {
      top: this.cardigan,
      hem: this.cardigan,
      bottom: skirtFabric,
      sleeve: this.cardigan,
      skin,
      legwear: tights,
      sock: tights,
      shoe: standard(0x2a1d1a, 0.35, 0.1),
      glove: skin,
    };
    this.slotNames = Object.keys(slots);
    this.restPose();
    this.buildBody(GRANDMA_SHAPE, GRANDMA_CLOTHES, slots, GRANDMA_FACE, face);

    // Pleated skirt draped over the thighs.
    const profile = [
      [0.17, 0.04],
      [0.2, -0.06],
      [0.25, -0.2],
      [0.32, -0.38],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    this.skirt = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), skirtFabric);
    this.root.add(this.skirt);
    const chestLen = this.body.length('chest');
    const buttonMat = standard(0xf5f0e0, 0.3);
    const buttons = [0.12, 0.34, 0.56].map((t) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), buttonMat);
      b.position.set(0, t * chestLen, -0.13 - t * 0.02);
      return b;
    });
    this.body.bones.chest.add(...buttons);
    this.body.bones.neck.add(pearlNecklace());
    this.bun = this.dressHead();
    this.flowerHelmet = this.buildFlowerHelmet();
    this.head.add(this.flowerHelmet);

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

  /** Grandma wears everything she has unlocked with cookies. */
  setOutfits(outfits: readonly OutfitId[]): void {
    const has = (id: OutfitId) => outfits.includes(id);
    this.flowerHelmet.visible = has('flowerHelmet');
    this.bun.visible = !this.flowerHelmet.visible;
    const top = has('leopardCardigan') ? this.leopard : this.cardigan;
    const mats = this.body.mesh.material as THREE.Material[];
    CARDIGAN_SLOTS.forEach((slot) => (mats[this.slotNames.indexOf(slot)] = top));
    const paint = has('goldenBike') ? this.gold : this.paint;
    this.paintedParts.forEach((m) => (m.material = paint));
  }

  private restPose(): void {
    const g = this.bike.geometry.grip;
    this.hip.set(0, 1.03, 0.33);
    this.shoulder.set(0, 1.49, 0.16);
    this.handTargets[0].set(g.x, g.y, g.z);
    this.handTargets[1].set(-g.x, g.y, g.z);
  }

  /** Silver perm with a bun, round gold glasses, and an "O" mouth for the rockets. */
  private dressHead(): THREE.Mesh {
    const hairMat = standard(0xe9e6e0, 0.95);
    this.head.add(new THREE.Mesh(permGeometry(), hairMat));
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), hairMat);
    bun.position.set(0, 0.1, 0.07);
    this.head.add(bun);

    const gold = standard(0xc9a54a, 0.25, 1);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0025, 6, 20), gold);
      rim.position.set(s * 0.032, 0.012, -0.093);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.09, 4), gold);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(s * 0.068, 0.016, -0.05);
      this.head.add(rim, arm);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.026, 5), gold);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.016, -0.097);
    // "Wheee!": a round open mouth while the rockets are lit.
    const wow = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), standard(0x5a1f2a, 0.6));
    wow.scale.set(0.9, 1.2, 0.45);
    wow.position.set(0, -0.05, -0.086);
    wow.visible = false;
    this.wow = wow;
    this.head.add(bridge, wow);
    return bun;
  }

  /** Unlockable: a mint bike helmet covered in daisies. */
  private buildFlowerHelmet(): THREE.Group {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      standard(0x9fe0c8, 0.35, 0.05),
    );
    shell.scale.set(1, 0.9, 1.18);
    shell.position.set(0, 0.035, 0.01);
    shell.rotation.x = -0.12;
    const strap = standard(0x6b4a3a, 0.7);
    const straps = [-1, 1].map((s) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.11, 5), strap);
      st.position.set(s * 0.074, -0.04, -0.01);
      return st;
    });
    group.add(shell, ...straps);
    const petal = new THREE.SphereGeometry(0.011, 6, 4).scale(1, 0.35, 2);
    const petalMat = standard(0xffffff, 0.6);
    const heart = standard(0xf2c230, 0.5);
    const spots: [number, number][] = [
      [0.2, 0],
      [0.55, 0.9],
      [0.55, -0.9],
      [0.6, 2.4],
      [0.6, -2.4],
      [0.9, 0.4],
      [0.9, -1.6],
    ];
    for (const [theta, phi] of spots) {
      const daisy = new THREE.Group();
      for (let k = 0; k < 8; k++) {
        const p = new THREE.Mesh(petal, petalMat);
        const a = (k / 8) * Math.PI * 2;
        p.position.set(Math.sin(a) * 0.015, 0, Math.cos(a) * 0.015);
        p.rotation.y = a;
        daisy.add(p);
      }
      daisy.add(new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), heart));
      const n = this.tmp.set(
        Math.sin(theta) * Math.sin(phi),
        Math.cos(theta),
        -Math.sin(theta) * Math.cos(phi),
      );
      daisy.position.set(n.x * 0.118, n.y * 0.106 + 0.035, n.z * 0.139 + 0.01);
      daisy.quaternion.setFromUnitVectors(v3(0, 1, 0), n);
      group.add(daisy);
    }
    group.visible = false;
    return group;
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
    this.wow.visible = this.feetUp >= 0.5;
    const shake = input.rocket > 0.5 ? Math.sin(input.time * 50) * 0.01 : 0;
    const bob = Math.sin(this.crank * 2) * 0.006;
    this.hip.set(0, 1.03 + bob, 0.33);
    this.shoulder.set(0, 1.49 + bob + shake, 0.16);
    const g = this.bike.geometry.grip;
    this.handTargets[0].set(g.x, g.y, g.z);
    // You ride on her right: she waves with her right hand, selfies with her left.
    this.handTargets[1].set(-g.x, g.y, g.z);
    this.handDirs[0].copy(HAND_FORWARD);
    this.handDirs[1].copy(HAND_FORWARD);
    if (input.selfie) {
      this.handTargets[1].set(-0.32, 1.8, 0.4);
      this.handDirs[1].set(0, 1, -0.3).normalize();
    } else if (input.waving) {
      this.handTargets[0].set(0.42 + Math.sin(input.time * 9) * 0.06, 1.9, 0.12);
      this.handDirs[0].set(Math.sin(input.time * 9) * 0.4, 1, 0).normalize();
    }
    this.solveBody();
    this.blink(input.dt);

    // Skirt hangs from the waist towards the knees.
    const j = this.joints;
    const mid = this.tmp.copy(j.thighR.to).add(j.thighL.to).multiplyScalar(0.5);
    this.skirt.position.copy(this.hip).add(this.tmp2.set(0, 0.07, 0));
    // The hem flutters in the wind of her speed (a lot more on rockets).
    this.skirtFlutter += input.dt * (6 + input.speed * 1.2);
    const flutter = Math.min(1, input.speed / 9) * 0.035 + input.rocket * 0.06;
    this.skirt.scale.set(
      1 + Math.sin(this.skirtFlutter) * flutter,
      1 - input.rocket * 0.08,
      1 + Math.sin(this.skirtFlutter * 1.3 + 1) * flutter,
    );
    this.skirt.quaternion.setFromUnitVectors(
      this.tmp2.set(0, -1, 0),
      mid.sub(this.skirt.position).normalize().lerp(this.tmp2, 0.35).normalize(),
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
      this.phone.position.copy(j.handL.to).add(this.tmp2.set(0, 0.03, -0.02));
      this.phone.lookAt(this.head.getWorldPosition(this.tmp));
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
