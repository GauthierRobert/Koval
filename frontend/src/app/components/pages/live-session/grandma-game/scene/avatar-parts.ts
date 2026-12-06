import * as THREE from 'three';
import { UP } from './bike-builder';

/** Body-building blocks for the avatars: limbs that follow IK, fabric textures. */

const TMP_DIR = new THREE.Vector3();

/** Two-bone IK: places the middle joint so that root→joint→target has the given lengths. */
export function solveTwoBone(
  root: THREE.Vector3,
  target: THREE.Vector3,
  upper: number,
  lower: number,
  pole: THREE.Vector3,
  outJoint: THREE.Vector3,
  outEnd: THREE.Vector3,
): void {
  const d = TMP_DIR.subVectors(target, root);
  const dist = Math.min(Math.max(d.length(), 1e-4), (upper + lower) * 0.999);
  d.normalize();
  const a = (upper * upper + dist * dist - lower * lower) / (2 * dist);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  outJoint.copy(root).addScaledVector(d, a).addScaledVector(side, h);
  outEnd.copy(root).addScaledVector(d, dist);
}

/**
 * Muscle shape along a limb: [position 0..1 from the start joint, radius multiplier]. The
 * multiplier scales the straight taper between the start and end radii.
 */
export type MuscleProfile = readonly (readonly [number, number])[];

/** Quadriceps bulge in the upper third, slimming to the knee. */
export const THIGH_PROFILE: MuscleProfile = [
  [0, 1],
  [0.18, 1.1],
  [0.42, 1.12],
  [0.75, 1.0],
  [0.92, 0.9],
  [1, 0.92],
];
/** Calf bulge just below the knee, then a slim Achilles above the ankle. */
export const CALF_PROFILE: MuscleProfile = [
  [0, 0.95],
  [0.12, 1.08],
  [0.3, 1.2],
  [0.55, 1.02],
  [0.82, 0.86],
  [1, 0.92],
];
/** Deltoid and biceps on the upper arm. */
export const UPPER_ARM_PROFILE: MuscleProfile = [
  [0, 1.12],
  [0.2, 1.05],
  [0.55, 1.08],
  [0.85, 0.95],
  [1, 0.95],
];
/** Forearm: fuller near the elbow, slim wrist. */
export const FOREARM_PROFILE: MuscleProfile = [
  [0, 1.05],
  [0.25, 1.12],
  [0.7, 0.95],
  [1, 0.85],
];

/** Closed lathe along +Y with the given radii (bottom to top). */
function limbGeometry(
  length: number,
  rStart: number,
  rEnd: number,
  profile: MuscleProfile,
  segments: number,
): THREE.BufferGeometry {
  const points = [new THREE.Vector2(0, 0)];
  for (const [t, k] of profile) {
    points.push(new THREE.Vector2(THREE.MathUtils.lerp(rStart, rEnd, t) * k, t * length));
  }
  points.push(new THREE.Vector2(0, length));
  return new THREE.LatheGeometry(points, segments);
}

/** A tapered segment of fixed length that can be pointed from one joint to the next. */
export class Limb {
  readonly mesh: THREE.Mesh;
  private readonly dir = new THREE.Vector3();

  constructor(
    length: number,
    rStart: number,
    rEnd: number,
    material: THREE.Material,
    jointSphere = true,
    profile?: MuscleProfile,
  ) {
    const geo = profile
      ? limbGeometry(length, rStart, rEnd, profile, 14)
      : new THREE.CylinderGeometry(rEnd, rStart, length, 14, 1).translate(0, length / 2, 0);
    this.mesh = new THREE.Mesh(geo, material);
    if (jointSphere) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(rEnd, 14, 10), material);
      cap.position.y = length;
      this.mesh.add(cap);
    }
  }

  point(from: THREE.Vector3, to: THREE.Vector3): void {
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(UP, this.dir.subVectors(to, from).normalize());
  }
}

/** A torso-like capsule spanning two points, scaled wider than deep. */
export class Trunk {
  readonly mesh: THREE.Mesh;
  private readonly dir = new THREE.Vector3();

  /**
   * `chest`/`waist`: width multipliers at the shoulders and the waist, so an athlete gets a
   * V-shaped back and grandma a rounder middle.
   */
  constructor(
    length: number,
    radius: number,
    material: THREE.Material,
    width = 1.3,
    depth = 0.85,
    shape: { chest: number; waist: number } = { chest: 1, waist: 1 },
  ) {
    const geo = new THREE.CapsuleGeometry(radius, length, 8, 20);
    geo.translate(0, length / 2, 0);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp(pos.getY(i) / length, 0, 1);
      // Waist just above the hips, widest across the chest, rounding off at the shoulders.
      const k =
        t < 0.3
          ? THREE.MathUtils.lerp(1, shape.waist, t / 0.3)
          : THREE.MathUtils.lerp(shape.waist, shape.chest, Math.min(1, (t - 0.3) / 0.5));
      pos.setX(i, pos.getX(i) * k);
    }
    geo.scale(width, 1, depth);
    geo.computeVertexNormals();
    this.mesh = new THREE.Mesh(geo, material);
  }

  point(from: THREE.Vector3, to: THREE.Vector3): void {
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(UP, this.dir.subVectors(to, from).normalize());
  }
}

/**
 * Cloth: lycra and wool catch light at grazing angles (sheen), which is what makes kit read
 * as fabric rather than plastic. Lite shading turns it into plain matte.
 */
export function fabric(
  color: number,
  roughness: number,
  sheen: { color: number; amount: number; roughness: number },
  extra: THREE.MeshPhysicalMaterialParameters = {},
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0,
    sheen: sheen.amount,
    sheenColor: new THREE.Color(sheen.color),
    sheenRoughness: sheen.roughness,
    ...extra,
  });
}

/** Skin: soft highlights and a faint warm sheen instead of a plastic shine. */
export function skinMaterial(color: number): THREE.MeshPhysicalMaterial {
  return fabric(color, 0.62, { color: 0xffc9b0, amount: 0.35, roughness: 0.6 });
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Modern race kit wrapped around the torso capsule (v = up): dark shoulder yoke, a white
 * pinstripe, then a warm gradient body with a darker hem, and faint diagonal sublimation lines.
 */
export function kitTexture(yoke: string, top: string, bottom: string): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    const body = ctx.createLinearGradient(0, 70, 0, 256);
    body.addColorStop(0, top);
    body.addColorStop(1, bottom);
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 10;
    for (let x = -256; x < 256; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.lineTo(x + 256, 0);
      ctx.stroke();
    }
    ctx.fillStyle = yoke;
    ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 62, 256, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 236, 256, 20);
    for (let i = 0; i < 3000; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 2);
    }
  });
}

/** Race number pinned on the back of the jersey. */
export function bibTexture(label: string, number: string, accent: string): THREE.CanvasTexture {
  return canvasTexture(128, 96, (ctx) => {
    ctx.fillStyle = '#f7f7f4';
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 128, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 11);
    ctx.fillStyle = '#14161b';
    ctx.font = 'bold 58px Inter, Arial, sans-serif';
    ctx.fillText(number, 64, 60);
  });
}

/** Chunky cable knit for grandma's cardigan. */
export function knitTexture(base: string, light: string): THREE.CanvasTexture {
  const t = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = light;
    ctx.lineWidth = 2;
    for (let x = 4; x < 128; x += 8) {
      for (let y = 0; y < 128; y += 6) {
        ctx.beginPath();
        ctx.moveTo(x - 3, y);
        ctx.lineTo(x, y + 4);
        ctx.lineTo(x + 3, y);
        ctx.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/** Woven wicker for the basket. */
export function wickerTexture(): THREE.CanvasTexture {
  const t = canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#7a5427';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        ctx.fillStyle = (x + y) % 16 ? '#c8944f' : '#b07e3e';
        ctx.fillRect(x + 1, y + 1, 6, 6);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** Soft blob shadow decal that stays on the road under a rider. */
export function blobShadow(texture: THREE.Texture): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 2.1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: texture,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    }),
  );
  mesh.position.y = 0.02;
  mesh.renderOrder = 2;
  return mesh;
}
