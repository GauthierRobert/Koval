import * as THREE from 'three';

/**
 * Sculpted heads: a sphere pushed into human proportions (narrow jaw, chin, brow ridge,
 * eye sockets, cheekbones, nose, lips), with vertex colours for lips, cheeks and brows,
 * real eyeballs that blink, and ears. Origin at the centre of the skull (ear level),
 * front is -Z, up is +Y. About 23 cm from chin to crown.
 */

export interface FaceSpec {
  skin: number;
  lips: number;
  /** Rosy cheeks (0..1). */
  blush: number;
  brows: number;
  iris: number;
  /** Older faces: softer jaw, fuller cheeks, smaller nose bridge. */
  age: number;
  /** Overall size multiplier. */
  scale: number;
}

export interface SculptedHead {
  group: THREE.Group;
  /** Upper eyelids: scale y to blink (1 open, 0.15 closed is handled by `blink`). */
  blink(amount: number): void;
  dispose(): void;
}

/** Upper lid rotation with the eye open (0 = lid down to the middle of the eye). */
const LID_OPEN = -0.62;

const bump = (dx: number, dy: number, dz: number, sx: number, sy: number, sz: number) =>
  Math.exp(-((dx * dx) / (sx * sx) + (dy * dy) / (sy * sy) + (dz * dz) / (sz * sz)));

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function sculptHead(spec: FaceSpec, material: (vertexColors: boolean) => THREE.Material) {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 48, 36);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const colors: number[] = [];
  const skin = new THREE.Color(spec.skin);
  const lips = new THREE.Color(spec.lips);
  const brows = new THREE.Color(spec.brows);
  const blush = new THREE.Color(0xe0707a);
  const c = new THREE.Color();
  const d = new THREE.Vector3();
  const s = spec.scale;
  const age = spec.age;

  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const front = -d.z; // 1 at the face
    const y = d.y;
    const ax = Math.abs(d.x);
    // Base skull: 15 cm wide, 20 cm deep, rounder at the back.
    let x = d.x * 0.074;
    const yy = d.y * (y > 0 ? 0.108 : 0.118);
    let z = d.z * (d.z > 0 ? 0.1 : 0.092);
    // Jaw narrows towards the chin and comes forward.
    const jaw = smooth(-0.15, -0.85, y);
    x *= 1 - jaw * (0.32 - age * 0.08);
    z -= jaw * 0.012 * Math.max(0, front);
    // Flat sides of the skull above the ears.
    x *= 1 - smooth(0.2, 0.8, y) * 0.06;
    // Chin.
    z -= bump(d.x, y + 0.82, front - 0.55, 0.28, 0.16, 0.5) * 0.014;
    // Brow ridge and eye sockets.
    z -= bump(ax - 0.36, y - 0.26, front - 0.9, 0.22, 0.07, 0.3) * 0.006;
    z += bump(ax - 0.36, y - 0.1, front - 0.92, 0.16, 0.1, 0.3) * 0.011;
    // Cheekbones (fuller with age).
    z -= bump(ax - 0.55, y + 0.08, front - 0.78, 0.22, 0.14, 0.4) * (0.007 + age * 0.004);
    x += Math.sign(d.x) * bump(ax - 0.62, y + 0.1, front - 0.7, 0.2, 0.18, 0.4) * age * 0.004;
    // Nose: bridge down to the tip, nostril wings.
    const nose = bump(d.x, y + 0.08, front - 1, 0.09, 0.2, 0.25);
    const tip = bump(d.x, y + 0.2, front - 1, 0.1, 0.07, 0.25);
    z -= nose * (0.016 - age * 0.003) + tip * 0.012;
    z -= bump(ax - 0.11, y + 0.24, front - 0.98, 0.07, 0.05, 0.25) * 0.004;
    // Lips and the mouth line.
    const lip = bump(d.x, y + 0.42, front - 0.97, 0.24, 0.07, 0.25);
    z -= lip * 0.006;
    z += bump(d.x, y + 0.42, front - 0.97, 0.22, 0.012, 0.25) * 0.003;
    pos.setXYZ(i, x * s, yy * s, z * s);

    c.copy(skin);
    c.lerp(lips, smooth(0.25, 0.7, lip));
    c.lerp(blush, bump(ax - 0.52, y + 0.15, front - 0.8, 0.2, 0.14, 0.4) * spec.blush * 0.45);
    c.lerp(brows, smooth(0.55, 0.85, bump(ax - 0.34, y - 0.3, front - 0.92, 0.18, 0.04, 0.3)));
    // Shade in the eye sockets and under the cheekbones gives the face its depth.
    c.multiplyScalar(1 - bump(ax - 0.36, y - 0.1, front - 0.92, 0.2, 0.12, 0.3) * 0.13);
    c.multiplyScalar(1 - bump(ax - 0.5, y + 0.3, front - 0.75, 0.15, 0.12, 0.4) * 0.06);
    // A touch of stubble shadow / jaw shade, and lighter forehead.
    c.multiplyScalar(1 - jaw * 0.06 * (1 - age) + smooth(0.3, 0.8, y) * front * 0.03);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const skull = new THREE.Mesh(geo, material(true));
  group.add(skull);

  // Eyes: white eyeballs with an iris, set into the sockets, and blinking upper lids.
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.25 });
  const iris = new THREE.MeshStandardMaterial({ color: spec.iris, roughness: 0.3 });
  const pupil = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.2 });
  const lidMat = material(false);
  const lash = new THREE.MeshStandardMaterial({ color: 0x2a1c16, roughness: 0.8 });
  const lids: THREE.Mesh[] = [];
  const lashGeo = new THREE.TorusGeometry(0.0142 * s, 0.0011 * s, 4, 16, Math.PI).rotateX(
    -Math.PI / 2,
  );
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.032 * s, 0.012 * s, -0.075 * s);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0135 * s, 16, 12), white);
    const ir = new THREE.Mesh(new THREE.CircleGeometry(0.0066 * s, 16), iris);
    ir.position.z = -0.0134 * s;
    ir.rotation.y = Math.PI;
    const pu = new THREE.Mesh(new THREE.CircleGeometry(0.0032 * s, 12), pupil);
    pu.position.z = -0.0136 * s;
    pu.rotation.y = Math.PI;
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0142 * s, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      lidMat,
    );
    lid.add(new THREE.Mesh(lashGeo, lash));
    lid.rotation.x = LID_OPEN;
    lids.push(lid);
    eye.add(ball, ir, pu, lid);
    group.add(eye);
  }

  // Ears: flattened shells with a rim, tilted back.
  const earGeo = new THREE.SphereGeometry(1, 14, 10);
  earGeo.scale(0.008 * s, 0.03 * s, 0.019 * s);
  const rimGeo = new THREE.TorusGeometry(0.017 * s, 0.0035 * s, 6, 16);
  rimGeo.scale(1, 1.5, 1);
  rimGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, lidMat);
    ear.position.set(side * 0.074 * s, -0.008 * s, 0.006 * s);
    ear.rotation.set(0.12, side * 0.25, 0);
    const rim = new THREE.Mesh(rimGeo, lidMat);
    rim.position.copy(ear.position).add(new THREE.Vector3(side * 0.003 * s, 0, 0));
    rim.rotation.copy(ear.rotation);
    group.add(ear, rim);
  }

  return {
    group,
    blink(amount: number) {
      const open = 1 - Math.min(1, Math.max(0, amount));
      lids.forEach((lid) => (lid.rotation.x = LID_OPEN - (1 - open) * 1.05));
    },
    dispose() {
      white.dispose();
      iris.dispose();
      pupil.dispose();
      lash.dispose();
    },
  } satisfies SculptedHead;
}
