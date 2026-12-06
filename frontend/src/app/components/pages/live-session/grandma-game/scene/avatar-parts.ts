import * as THREE from 'three';

/** Building blocks for the avatars: two-bone IK, cloth and skin materials, fabric textures. */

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
