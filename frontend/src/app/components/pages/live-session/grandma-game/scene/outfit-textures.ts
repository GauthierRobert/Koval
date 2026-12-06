import * as THREE from 'three';
import { SeededRandom } from '../engine/seeded-random';

/** Leopard print for grandma's unlockable cardigan: tan wool with dark rosettes. */
export function leopardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9a356';
  ctx.fillRect(0, 0, 256, 256);
  const rng = new SeededRandom(7);
  for (let i = 0; i < 70; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const r = rng.range(7, 13);
    // Each rosette is drawn at its wrapped copies too, so the print tiles without seams.
    for (const dx of [-256, 0, 256]) {
      for (const dy of [-256, 0, 256]) {
        ctx.fillStyle = '#b8742f';
        ctx.beginPath();
        ctx.ellipse(x + dx, y + dy, r, r * 0.8, i, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2a1a10';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([r * 0.9, r * 0.45]);
        ctx.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.anisotropy = 4;
  return t;
}
