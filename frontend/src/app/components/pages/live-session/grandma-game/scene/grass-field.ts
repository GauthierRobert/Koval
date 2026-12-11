import * as THREE from 'three';
import { RouteTrack, TrackSample, emptySample } from '../engine/route-track';
import { SeededRandom } from '../engine/seeded-random';
import { RouteMap } from '../maps/map-types';
import { TerrainField } from './terrain-field';
import { ROAD_HALF_WIDTH, TerrainColorer } from './world-builder';

/**
 * Thousands of wind-blown grass tufts in a window that travels with the rider. The road is
 * cut into slices; each slice owns a fixed set of instance slots in a ring buffer and is
 * refilled (deterministically) only when it enters the window, so the cost per frame is tiny.
 */

const SLICE_M = 5;
const BEHIND_M = 45;
const AHEAD_M = 155;
const SLICES = Math.ceil((BEHIND_M + AHEAD_M) / SLICE_M);
const BAND_M = 22;

/** `blades` per tuft, each of `segs` quads: the lower tiers draw far fewer triangles. */
function tuftGeometry(blades: number, segs: number): THREE.BufferGeometry {
  const rng = new SeededRandom(77);
  const pos: number[] = [];
  const col: number[] = [];
  const nrm: number[] = [];
  const index: number[] = [];
  const root = new THREE.Color(0x55574a);
  const tip = new THREE.Color(0xf2f0dc);
  const c = new THREE.Color();
  for (let b = 0; b < blades; b++) {
    const yaw = rng.range(0, Math.PI * 2);
    const lean = rng.range(0.15, 0.6);
    const height = rng.range(0.14, 0.34);
    const width = rng.range(0.012, 0.022);
    const ox = rng.range(-0.2, 0.2);
    const oz = rng.range(-0.2, 0.2);
    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const start = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = width * (1 - t * 0.92);
      const bend = lean * t * t * height;
      const cx = ox + dx * bend;
      const cz = oz + dz * bend;
      const y = height * t;
      // Blade plane is perpendicular to its lean direction.
      pos.push(cx - dz * w, y, cz + dx * w, cx + dz * w, y, cz - dx * w);
      c.copy(root).lerp(tip, Math.pow(t, 0.9));
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      // Normals mostly up so the tufts take the same light as the ground beneath them.
      nrm.push(dx * 0.3, 0.95, dz * 0.3, dx * 0.3, 0.95, dz * 0.3);
    }
    for (let s = 0; s < segs; s++) {
      const a = start + s * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(index);
  return geo;
}

export class GrassField {
  readonly mesh: THREE.InstancedMesh;
  private perSlice: number;
  private readonly owner = new Int32Array(SLICES).fill(-1 << 30);
  private readonly uniforms = { windTime: { value: 0 }, windStrength: { value: 1 } };
  private readonly matrix = new THREE.Matrix4();
  private readonly hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly q = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly sample: TrackSample = emptySample();
  private readonly palette: THREE.Color[];

  constructor(
    private readonly map: RouteMap,
    private readonly track: RouteTrack,
    private readonly field: TerrainField,
    private readonly colorer: TerrainColorer,
    count: number,
    shadows: boolean,
    blades = 11,
  ) {
    this.perSlice = Math.max(1, Math.floor(count / SLICES));
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.5,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['windTime'] = this.uniforms.windTime;
      shader.uniforms['windStrength'] = this.uniforms.windStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float windTime;\nuniform float windStrength;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           {
             vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
             float h = position.y * position.y * 6.0;
             float gust = sin(windTime * 1.3 + ip.x * 0.06 + ip.z * 0.045) * 0.5 + 0.5;
             float w = sin(windTime * 2.6 + ip.x * 0.7 + ip.z * 0.5) * (0.35 + gust * 0.65);
             transformed.x += w * h * 0.22 * windStrength;
             transformed.z += (w * 0.6 + 0.3) * h * 0.14 * windStrength;
           }`,
        );
    };
    material.customProgramCacheKey = () => 'koval-grass-v1';
    this.mesh = new THREE.InstancedMesh(
      tuftGeometry(blades, blades >= 10 ? 3 : 2),
      material,
      this.perSlice * SLICES,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = shadows;
    for (let i = 0; i < this.mesh.count; i++) {
      this.mesh.setMatrixAt(i, this.hidden);
      this.mesh.setColorAt(i, this.color.setRGB(1, 1, 1));
    }
    const theme = map.theme;
    this.palette = [
      new THREE.Color(theme.grass),
      new THREE.Color(theme.grassAlt),
      new THREE.Color(theme.grass).lerp(new THREE.Color(theme.sand), 0.35),
      new THREE.Color(theme.grassAlt).lerp(new THREE.Color(0xffffff), 0.12),
    ].map((c) => c.multiplyScalar(1.25));
  }

  /**
   * Fewer tufts (a lower quality tier) without a new mesh: the instance buffer keeps its
   * size, only the first slots are drawn, and every slice is refilled on the next update.
   */
  setCount(count: number): void {
    const perSlice = Math.max(1, Math.floor(count / SLICES));
    if (perSlice >= this.perSlice) return;
    this.perSlice = perSlice;
    this.mesh.count = perSlice * SLICES;
    this.owner.fill(-1 << 30);
  }

  /** Refills slices entering the window around the rider. */
  update(time: number, riderDist: number, wind: number): void {
    this.uniforms.windTime.value = time;
    this.uniforms.windStrength.value = wind;
    const first = Math.floor((riderDist - BEHIND_M) / SLICE_M);
    let changed = false;
    for (let slice = first; slice < first + SLICES; slice++) {
      const slot = ((slice % SLICES) + SLICES) % SLICES;
      if (this.owner[slot] === slice) continue;
      this.owner[slot] = slice;
      this.fill(slot, slice);
      changed = true;
    }
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  private fill(slot: number, slice: number): void {
    const track = this.track;
    const base = slot * this.perSlice;
    const startDist = slice * SLICE_M;
    const outside = !this.map.loop && (startDist < 0 || startDist > track.length);
    const sliceKey = this.map.loop ? Math.floor(track.wrap(startDist) / SLICE_M) : slice;
    const rng = new SeededRandom(sliceKey * 7919 + 17);
    const waterLevel = this.map.theme.water?.level ?? -Infinity;
    for (let k = 0; k < this.perSlice; k++) {
      const i = base + k;
      if (outside) {
        this.mesh.setMatrixAt(i, this.hidden);
        continue;
      }
      const d = startDist + rng.range(0, SLICE_M);
      const side = rng.chance(0.5) ? 1 : -1;
      // Denser near the road edge, thinning out into the fields.
      const lateral = side * (ROAD_HALF_WIDTH + 0.4 + Math.pow(rng.next(), 1.6) * BAND_M);
      const s = track.sample(d, this.sample);
      const x = s.x + Math.sin(s.heading) * lateral;
      const y = s.y - Math.cos(s.heading) * lateral;
      const near = Math.abs(lateral) < 5.4;
      const z = near ? s.z - 0.12 : this.field.height(x, y);
      const slope = near ? 0 : Math.abs(this.field.height(x + 1.5, y) - z) / 1.5;
      const scale =
        rng.range(0.7, 1.35) *
        (near ? 0.7 : 1) *
        (1.15 - ((Math.abs(lateral) - ROAD_HALF_WIDTH) / BAND_M) * 0.4);
      if (
        z < waterLevel + 0.3 ||
        !this.colorer.grassy(x, y, z, slope) ||
        this.field.proximity(x, y).distance < ROAD_HALF_WIDTH + 0.3
      ) {
        this.mesh.setMatrixAt(i, this.hidden);
        continue;
      }
      this.euler.set(0, rng.range(0, Math.PI * 2), 0);
      this.matrix.compose(
        this.p.set(x, z - 0.02, -y),
        this.q.setFromEuler(this.euler),
        this.s.set(scale, scale * rng.range(0.8, 1.3), scale),
      );
      this.mesh.setMatrixAt(i, this.matrix);
      this.mesh.setColorAt(i, this.color.copy(this.palette[rng.int(0, this.palette.length - 1)]));
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
