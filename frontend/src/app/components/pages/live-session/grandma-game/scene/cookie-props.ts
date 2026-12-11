import * as THREE from 'three';
import type { Cookie } from '../engine/cookie-trail';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RaceState } from '../engine/grandma-race';

/**
 * Grandma's biscuits on the road: big golden chocolate-chip cookies that hover and spin
 * over a soft glow, so they read from the chase camera. Collected ones pop up and vanish;
 * snatched ones fly to grandma. A small fixed pool: no allocation while riding.
 */

const POOL = 5;
const HOVER_M = 1;
/** Larger than life, so a cookie reads from the chase camera well before you reach it. */
const SIZE = 2;
const POP_S = 0.55;

type Place = (obj: THREE.Object3D, distance: number, lateral: number) => void;

interface Slot {
  root: THREE.Group;
  biscuit: THREE.Group;
  glow: THREE.Mesh;
  id: number;
}

export class CookieProps {
  readonly group = new THREE.Group();
  private readonly slots: Slot[] = [];
  private readonly from = new THREE.Vector3();

  constructor(glowTexture: THREE.Texture) {
    const biscuitGeo = biscuitGeometry();
    const biscuitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffc35a,
      alphaMap: glowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowGeo = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2);
    for (let i = 0; i < POOL; i++) {
      const biscuit = new THREE.Mesh(biscuitGeo, biscuitMat);
      // Stands up like a coin, facing the riders as it spins.
      biscuit.rotation.x = Math.PI / 2;
      const spinner = new THREE.Group();
      spinner.add(biscuit);
      spinner.position.y = HOVER_M;
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.y = 0.04;
      glow.renderOrder = 2;
      const root = new THREE.Group();
      root.add(spinner, glow);
      root.visible = false;
      this.group.add(root);
      this.slots.push({ root, biscuit: spinner, glow, id: 0 });
    }
  }

  /**
   * `place` puts an object at a lap distance and lateral offset on the road; `grandma` is
   * her world position (where snatched cookies fly).
   */
  update(
    cookies: readonly Cookie[],
    race: RaceState,
    time: number,
    place: Place,
    grandma: THREE.Vector3,
  ): void {
    let used = 0;
    for (const c of cookies) {
      if (used >= POOL) break;
      const slot = this.slots[used++];
      slot.root.visible = true;
      slot.id = c.id;
      // Cookie positions are in total metres; the track is sampled on the current lap.
      place(slot.root, race.riderDist + (c.at - race.totalDistance), c.lateral);
      const spin = slot.biscuit;
      spin.rotation.y = time * 2.6 + c.id;
      spin.position.y = HOVER_M + Math.sin(time * 3 + c.id) * 0.06;
      spin.scale.setScalar(SIZE);
      slot.glow.visible = c.state === 'ahead';
      if (c.state === 'ahead') continue;
      const t = Math.min(1, (race.rideSeconds - c.resolvedAt) / POP_S);
      if (c.state === 'collected') {
        // Pops up into the rider's pocket.
        spin.position.y += t * 1.2;
        spin.rotation.y += t * 12;
        spin.scale.setScalar(SIZE * Math.max(0.001, 1 + t * 0.4 - t * t * 1.4));
      } else {
        // Whisked away to grandma's basket.
        slot.root.updateMatrixWorld();
        this.from.copy(grandma);
        this.from.y += 1.2;
        slot.root.worldToLocal(this.from);
        spin.position.lerp(this.from, t);
        spin.scale.setScalar(SIZE * Math.max(0.001, 1 - t * 0.7));
      }
    }
    for (let i = used; i < POOL; i++) this.slots[i].root.visible = false;
  }
}

/**
 * The whole biscuit as one mesh with baked colours (dough, darker baked rim, chocolate
 * chips): one draw call per cookie instead of twelve.
 */
function biscuitGeometry(): THREE.BufferGeometry {
  const tinted = (geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    const color = new THREE.Color(hex);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };
  // A slightly domed disc with a darker baked rim.
  const dome = () => {
    const g = new THREE.SphereGeometry(0.17, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    g.scale(1, 0.22, 1);
    return g;
  };
  const parts = [
    tinted(dome(), 0xc5843a),
    tinted(dome().rotateX(Math.PI), 0xc5843a),
    tinted(new THREE.TorusGeometry(0.165, 0.022, 8, 28).rotateX(Math.PI / 2), 0xa86a2c),
  ];
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4;
    const r = 0.03 + (k / 9) * 0.11;
    const side = k % 2 ? 1 : -1;
    const chip = new THREE.DodecahedronGeometry(0.024, 0);
    chip.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * r, side * (0.036 - r * 0.08), Math.sin(a) * r),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(a, a * 0.7, 0)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parts.push(tinted(chip, 0x3b2013));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}
