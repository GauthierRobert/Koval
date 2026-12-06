import * as THREE from 'three';

/**
 * A seamless human body as one skinned mesh. Each body part is a single tube lofted from
 * anatomical cross-sections (hips, waist, ribcage, quads, knee, calves, deltoids...) along a
 * chain of bones: a whole leg is one surface from the hip to the ankle, so knees, elbows and
 * the waist bend smoothly instead of showing two tubes crossing. Clothing is a material per
 * band of rings (jersey, bib shorts, skin, socks, shoes).
 *
 * The parts are lofted with every chain straight, then bent into the bind pose (the riding
 * position) by the skinning itself, so the mesh only deforms a little away from where riders
 * spend their time and joints keep their volume.
 *
 * Every bone frame is built from two joint positions with one recipe (Y along the bone, the
 * lateral axis from the rider's right), used both for the bind pose and every frame, so the
 * animation is simply "put the joints where IK says, rebuild the frames".
 */

export type BoneName =
  | 'pelvis'
  | 'chest'
  | 'neck'
  | 'head'
  | 'thighR'
  | 'thighL'
  | 'shinR'
  | 'shinL'
  | 'footR'
  | 'footL'
  | 'upperArmR'
  | 'upperArmL'
  | 'forearmR'
  | 'forearmL'
  | 'handR'
  | 'handL';

/** Bones that point up (trunk, head): their front faces forward; limbs point down. */
const UPWARD: ReadonlySet<BoneName> = new Set(['pelvis', 'chest', 'neck', 'head']);

export const BONE_NAMES: readonly BoneName[] = [
  'pelvis',
  'chest',
  'neck',
  'head',
  'thighR',
  'thighL',
  'shinR',
  'shinL',
  'footR',
  'footL',
  'upperArmR',
  'upperArmL',
  'forearmR',
  'forearmL',
  'handR',
  'handL',
];

/** Joint positions (rig space) at both ends of every bone. */
export type BonePose = Record<BoneName, { from: THREE.Vector3; to: THREE.Vector3 }>;

/**
 * Cross-section of a part. `t`: position along the chain, in bones (0 = start joint of the
 * first bone, 1 = the joint with the second bone...; may overshoot the ends to tuck into
 * the neighbouring part). `rx`/`rz`: half width (sideways) and half depth (front-back).
 * `dz`: shift towards the front (negative: back, e.g. calves and glutes). `slot`: material
 * of the band from this ring to the next.
 */
export interface Ring {
  t: number;
  rx: number;
  rz: number;
  dx?: number;
  dz?: number;
  slot: string;
}

export interface PartSpec {
  /** The chain of bones the part runs along (thigh + shin, upper arm + forearm...). */
  bones: BoneName[];
  /** Right (1) or left (-1) limb: lateral offsets `dx` are mirrored. Trunk: 1. */
  side: 1 | -1;
  rings: Ring[];
  /** Joint blending: the bone before the start joint and after the end joint. */
  parent?: BoneName;
  child?: BoneName;
  /** Superellipse exponent of the sections: 2 = ellipse, higher = boxier (trunk). */
  squareness?: number;
  closeStart?: boolean;
  closeEnd?: boolean;
}

const SEGMENTS = 24;
/** Rings inserted between two authored rings (Catmull-Rom), for smooth silhouettes. */
const SUBDIVIDE = 2;
/** Fraction of a bone near each joint whose vertices are shared with the next bone. */
const BLEND = 0.24;

const L_REF = new THREE.Vector3(1, 0, 0);
const _y = new THREE.Vector3();
const _x = new THREE.Vector3();
const _z = new THREE.Vector3();

/**
 * Frame of a bone: Y along it, X the rider's right projected off Y, Z = X × Y. Front (the
 * face, the knee caps, the chest) is -Z for upward bones and +Z for limbs.
 */
export function boneFrame(
  from: THREE.Vector3,
  to: THREE.Vector3,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  _y.subVectors(to, from).normalize();
  _x.copy(L_REF).addScaledVector(_y, -L_REF.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  out.makeBasis(_x, _y, _z).setPosition(from);
  return out;
}

/** Sign that turns a ring's `dz` (towards the front) into the bone's local Z. */
const frontSign = (name: BoneName) => (UPWARD.has(name) ? -1 : 1);

/**
 * The pose the parts are lofted in: the same joints as `bind`, with the spine, legs and
 * arms straightened (each chain continues its first bone), and what hangs off them moved
 * along.
 */
export function straightPose(bind: BonePose): BonePose {
  const pose = Object.fromEntries(
    BONE_NAMES.map((n) => [n, { from: bind[n].from.clone(), to: bind[n].to.clone() }]),
  ) as BonePose;
  const dir = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const extend = (first: BoneName, second: BoneName, hanging: BoneName[]) => {
    dir.subVectors(pose[first].to, pose[first].from).normalize();
    const len = pose[second].from.distanceTo(pose[second].to);
    delta.copy(pose[second].to);
    pose[second].from.copy(pose[first].to);
    pose[second].to.copy(pose[second].from).addScaledVector(dir, len);
    delta.subVectors(pose[second].to, delta);
    hanging.forEach((n) => {
      pose[n].from.add(delta);
      pose[n].to.add(delta);
    });
  };
  extend('pelvis', 'chest', [
    'neck',
    'head',
    'upperArmR',
    'upperArmL',
    'forearmR',
    'forearmL',
    'handR',
    'handL',
  ]);
  extend('thighR', 'shinR', ['footR']);
  extend('thighL', 'shinL', ['footL']);
  extend('upperArmR', 'forearmR', ['handR']);
  extend('upperArmL', 'forearmL', ['handL']);
  return pose;
}

export class SkinnedBody {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: Record<BoneName, THREE.Bone>;
  private readonly lengths = new Map<BoneName, number>();
  private readonly frame = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();

  /**
   * `root`: the rig group (bones and mesh are added to it; it must be at the origin while
   * binding). `bind`: the joint positions of the bind pose (a typical riding pose). `slots`:
   * material for each slot name.
   */
  constructor(
    root: THREE.Object3D,
    bind: BonePose,
    parts: PartSpec[],
    slots: Record<string, THREE.Material>,
  ) {
    const bones = {} as Record<BoneName, THREE.Bone>;
    for (const name of BONE_NAMES) {
      const bone = new THREE.Bone();
      bone.name = name;
      bones[name] = bone;
      root.add(bone);
      this.lengths.set(name, bind[name].from.distanceTo(bind[name].to));
    }
    this.bones = bones;
    this.pose(bind);
    root.updateMatrixWorld(true);

    const slotNames = Object.keys(slots);
    const geometry = buildGeometry(parts, straightPose(bind), bind, slotNames);
    this.mesh = new THREE.SkinnedMesh(
      geometry,
      slotNames.map((n) => slots[n]),
    );
    this.mesh.frustumCulled = false;
    root.add(this.mesh);
    root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(BONE_NAMES.map((n) => bones[n])));
  }

  /** Moves every bone to the given joint positions (rig space). */
  pose(joints: BonePose): void {
    for (const name of BONE_NAMES) {
      const { from, to } = joints[name];
      boneFrame(from, to, this.frame).decompose(this.pos, this.quat, this.scale);
      this.bones[name].position.copy(this.pos);
      this.bones[name].quaternion.copy(this.quat);
    }
  }

  length(name: BoneName): number {
    return this.lengths.get(name) ?? 0;
  }
}

interface RingWeights {
  bone: BoneName;
  seg: number;
  local: number;
  other?: BoneName;
  w: number;
}

/** Weights of a ring at chain position `t`: its own bone, and the joint neighbour. */
function weigh(part: PartSpec, t: number): RingWeights {
  const n = part.bones.length;
  const seg = Math.max(0, Math.min(n - 1, Math.floor(t)));
  const local = t - seg;
  let other: BoneName | undefined;
  let w = 0;
  if (local < BLEND) {
    other = seg > 0 ? part.bones[seg - 1] : part.parent;
    w = 0.5 * smooth(1 - Math.max(0, local) / BLEND);
  } else if (local > 1 - BLEND) {
    other = seg < n - 1 ? part.bones[seg + 1] : part.child;
    w = 0.5 * smooth(1 - Math.max(0, 1 - local) / BLEND);
  }
  return { bone: part.bones[seg], seg, local, other, w: other ? w : 0 };
}

/**
 * Lofts every part in the straight pose, writes the skin indices and weights, then bends
 * the vertices into the bind pose with the same weights (linear blend skinning).
 */
function buildGeometry(
  parts: PartSpec[],
  straight: BonePose,
  bind: BonePose,
  slotNames: string[],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const bySlot = new Map<string, number[]>(slotNames.map((n) => [n, []]));
  const boneIndex = (n: BoneName) => BONE_NAMES.indexOf(n);
  const frames = new Map<BoneName, THREE.Matrix4>();
  // Straight pose → bind pose, per bone.
  const bends = new Map<BoneName, THREE.Matrix4>();
  for (const name of BONE_NAMES) {
    const s = boneFrame(straight[name].from, straight[name].to, new THREE.Matrix4());
    const b = boneFrame(bind[name].from, bind[name].to, new THREE.Matrix4());
    frames.set(name, s);
    bends.set(name, b.multiply(s.clone().invert()));
  }
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const acc = new THREE.Vector3();

  /** Writes `p` (bone-local) as a vertex: into the straight pose, then bent into the bind. */
  const emit = (rw: RingWeights, u: number, v: number) => {
    p.applyMatrix4(frames.get(rw.bone)!);
    acc
      .copy(p)
      .applyMatrix4(bends.get(rw.bone)!)
      .multiplyScalar(1 - rw.w);
    if (rw.other && rw.w > 0)
      acc.add(q.copy(p).applyMatrix4(bends.get(rw.other)!).multiplyScalar(rw.w));
    positions.push(acc.x, acc.y, acc.z);
    uvs.push(u, v);
    skinIndex.push(boneIndex(rw.bone), rw.other ? boneIndex(rw.other) : 0, 0, 0);
    skinWeight.push(1 - rw.w, rw.w, 0, 0);
  };

  for (const part of parts) {
    const fs = frontSign(part.bones[0]);
    const n = part.squareness ?? 2;
    const base = positions.length / 3;
    const rings = refine(part.rings);
    const len = (seg: number) => {
      const bone = straight[part.bones[seg]];
      return bone.from.distanceTo(bone.to);
    };
    const v = (r: number) => r / Math.max(1, rings.length - 1);

    rings.forEach((ring, r) => {
      const rw = weigh(part, ring.t);
      const along = rw.local * len(rw.seg);
      for (let k = 0; k <= SEGMENTS; k++) {
        const a = (k / SEGMENTS) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        // Superellipse: |x/rx|^n + |z/rz|^n = 1.
        const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * ring.rx;
        const z = Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * ring.rz;
        p.set(x + (ring.dx ?? 0) * part.side, along, fs * (z + (ring.dz ?? 0)));
        emit(rw, k / SEGMENTS, v(r));
      }
    });

    for (let r = 0; r < rings.length - 1; r++) {
      const list = bySlot.get(rings[r].slot);
      if (!list) throw new Error(`Unknown material slot ${rings[r].slot}`);
      for (let k = 0; k < SEGMENTS; k++) {
        const a = base + r * (SEGMENTS + 1) + k;
        const b = a + SEGMENTS + 1;
        // Trunk frames mirror the front axis, which flips the winding.
        if (fs > 0) list.push(a, b, a + 1, a + 1, b, b + 1);
        else list.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    // Caps: a fan to the centre of the first / last ring.
    const cap = (r: number, flip: boolean) => {
      const ring = rings[r];
      const rw = weigh(part, ring.t);
      const centre = positions.length / 3;
      p.set((ring.dx ?? 0) * part.side, rw.local * len(rw.seg), fs * (ring.dz ?? 0));
      emit(rw, 0.5, v(r));
      const list = bySlot.get(ring.slot)!;
      for (let k = 0; k < SEGMENTS; k++) {
        const a = base + r * (SEGMENTS + 1) + k;
        if (flip !== fs < 0) list.push(centre, a + 1, a);
        else list.push(centre, a, a + 1);
      }
    };
    if (part.closeStart) cap(0, false);
    if (part.closeEnd) cap(rings.length - 1, true);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const index: number[] = [];
  slotNames.forEach((name, i) => {
    const list = bySlot.get(name)!;
    geometry.addGroup(index.length, list.length, i);
    index.push(...list);
  });
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Inserts smoothly interpolated rings between the authored ones (same band material). */
function refine(rings: Ring[]): Ring[] {
  const out: Ring[] = [];
  const at = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))];
  const cr = (a: number, b: number, c: number, d: number, u: number) =>
    0.5 *
    (2 * b +
      (c - a) * u +
      (2 * a - 5 * b + 4 * c - d) * u * u +
      (3 * b - a - 3 * c + d) * u * u * u);
  for (let i = 0; i < rings.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push(b);
    for (let k = 1; k <= SUBDIVIDE; k++) {
      const u = k / (SUBDIVIDE + 1);
      const f = (key: 't' | 'rx' | 'rz' | 'dx' | 'dz') =>
        cr(a[key] ?? 0, b[key] ?? 0, c[key] ?? 0, d[key] ?? 0, u);
      out.push({ t: f('t'), rx: f('rx'), rz: f('rz'), dx: f('dx'), dz: f('dz'), slot: b.slot });
    }
  }
  out.push(rings[rings.length - 1]);
  return out;
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
