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
  ) {
    const geo = new THREE.CylinderGeometry(rEnd, rStart, length, 14, 1);
    geo.translate(0, length / 2, 0);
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

  constructor(length: number, radius: number, material: THREE.Material, width = 1.3, depth = 0.85) {
    const geo = new THREE.CapsuleGeometry(radius, length, 6, 18);
    geo.translate(0, length / 2, 0);
    geo.scale(width, 1, depth);
    this.mesh = new THREE.Mesh(geo, material);
  }

  point(from: THREE.Vector3, to: THREE.Vector3): void {
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(UP, this.dir.subVectors(to, from).normalize());
  }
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
