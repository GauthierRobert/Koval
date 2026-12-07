import * as THREE from 'three';
import { RouteTrack } from '../engine/route-track';
import { fractalNoise2D, SeededRandom, seedFrom } from '../engine/seeded-random';
import { MapTheme, RouteMap } from '../maps/map-types';
import { QualitySettings } from './quality';
import {
  asphalt,
  bannerTexture,
  CHECKER,
  cobbles,
  POLKA,
  RoadTextures,
  waterNormals,
} from './surface-textures';
import { createTerrainMaterial } from './terrain-material';
import { TerrainField } from './terrain-field';

/**
 * Static world geometry: terrain, road, water, arches, distant mountain ranges.
 * Route coordinates (x east, y north, z up) map to Three.js as (x, z, -y).
 */

export interface World {
  group: THREE.Group;
  water?: THREE.Mesh;
  extent: { minX: number; maxX: number; minY: number; maxY: number };
  /** Ripples, wet road. Called every frame. */
  update(dt: number, time: number, wetness: number): void;
}

const CORRIDOR_LATERALS = [3.4, 4.4, 5.4, 7, 10, 14, 19, 26, 34];
/** The coarse grid is cut away within this distance of the road; the corridor fills the hole. */
const GRID_HOLE = 30;
export const ROAD_HALF_WIDTH = 3.9;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function buildWorld(
  map: RouteMap,
  track: RouteTrack,
  field: TerrainField,
  quality: QualitySettings,
): World {
  const group = new THREE.Group();
  const theme = map.theme;
  const margin = map.id === 'alpine' ? 1100 : 750;
  const b = track.bounds;
  const extent = {
    minX: b.minX - margin,
    maxX: b.maxX + margin,
    minY: b.minY - margin,
    maxY: b.maxY + margin,
  };
  const terrainMat = createTerrainMaterial();
  const colorer = new TerrainColorer(theme, field);
  const grid = buildTerrainGrid(field, extent, quality.terrainGrid, colorer, b.minZ - 40, margin);
  const terrain = new THREE.Mesh(grid.geometry, terrainMat);
  const corridor = new THREE.Mesh(buildCorridor(track, field, colorer, grid.cell), terrainMat);
  terrain.receiveShadow = corridor.receiveShadow = quality.shadowMapSize > 0;
  const road = buildRoad(map, track, quality);
  group.add(terrain, corridor, ...road.meshes, ...buildArches(map, track, quality));

  const skirt = new THREE.Mesh(
    new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(theme.grass).lerp(new THREE.Color(theme.fog), 0.5),
    }),
  );
  skirt.position.y = b.minZ - 40;
  group.add(skirt);

  let water: THREE.Mesh | undefined;
  let ripples: THREE.Texture | undefined;
  if (theme.water) {
    ripples = waterNormals();
    ripples.repeat.set(5000, 5000);
    water = new THREE.Mesh(
      new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(theme.water.color).multiplyScalar(0.55),
        roughness: 0.12,
        metalness: 0.05,
        normalMap: ripples,
        normalScale: new THREE.Vector2(0.18, 0.18),
        envMapIntensity: 1.5,
        transparent: true,
        opacity: 0.9,
      }),
    );
    water.position.y = theme.water.level;
    water.receiveShadow = quality.shadowMapSize > 0;
    group.add(water);
  }

  group.add(...buildMountainRanges(map, extent, b.minZ));

  const waterLevel = theme.water?.level ?? 0;
  return {
    group,
    water,
    extent,
    update(dt, time, wetness) {
      if (ripples && water) {
        ripples.offset.set(time * 0.012, time * 0.007);
        water.position.y = waterLevel + Math.sin(time * 0.8) * 0.04;
      }
      road.setWetness(wetness);
    },
  };
}

export class TerrainColorer {
  private readonly c = {
    grass: new THREE.Color(),
    grassAlt: new THREE.Color(),
    dirt: new THREE.Color(),
    rock: new THREE.Color(),
    snow: new THREE.Color(),
    sand: new THREE.Color(),
  };
  private readonly fields: THREE.Color[];
  private readonly tmp = new THREE.Color();
  private readonly cosA: number;
  private readonly sinA: number;

  constructor(
    private readonly theme: MapTheme,
    private readonly field: TerrainField,
  ) {
    this.c.grass.setHex(theme.grass);
    this.c.grassAlt.setHex(theme.grassAlt);
    this.c.dirt.setHex(theme.dirt);
    this.c.rock.setHex(theme.rock);
    this.c.snow.setHex(theme.snow);
    this.c.sand.setHex(theme.sand);
    this.fields = (theme.fields ?? []).map((c) => new THREE.Color(c));
    const angle = (theme.fields?.length ?? 0) * 0.37;
    this.cosA = Math.cos(angle);
    this.sinA = Math.sin(angle);
  }

  /** Farm parcels: rotated grid of strips, each with its own crop. */
  private parcel(x: number, y: number, out: THREE.Color, slope: number): void {
    if (!this.fields.length || slope > 0.25) return;
    if (this.field.proximity(x, y).distance < 14) return;
    const u = x * this.cosA + y * this.sinA;
    const v = -x * this.sinA + y * this.cosA;
    const i = Math.floor(u / 140);
    const j = Math.floor(v / (60 + (Math.abs(i) % 3) * 25));
    const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1;
    const crop = this.fields[Math.floor(h * this.fields.length)];
    // Soft parcel edges (hedgerows/ditches read as darker lines).
    const fu = (u / 140) % 1;
    const edge = Math.min(Math.abs(fu), 1 - Math.abs(fu)) < 0.03 ? 0.7 : 1;
    out.lerp(crop, 0.85 * (1 - smoothstep(0.12, 0.25, slope))).multiplyScalar(edge);
  }

  color(x: number, y: number, h: number, slope: number, out: THREE.Color): THREE.Color {
    const detail = this.field.detail(x, y);
    out.copy(this.c.grass).lerp(this.c.grassAlt, (detail + 1) / 2);
    const t = this.theme;
    if (t.water && h < t.water.level + (t.sandBand ?? 2.5))
      return out.copy(this.c.sand).lerp(this.c.dirt, h < t.water.level ? 0.5 : 0);
    this.parcel(x, y, out, slope);
    if (slope > 0.55) out.lerp(this.c.rock, smoothstep(0.55, 1.0, slope));
    if (h > t.rockLine + detail * 50) {
      out.lerp(this.c.rock, 0.85);
      // Patches of dark scrub cling to the rock (garrigue, dwarf pines).
      const scrub = this.field.detail(x * 4.3 + 91, y * 4.3 - 37);
      if (slope < 0.9)
        out.lerp(
          this.tmp.copy(this.c.grass).multiplyScalar(0.5),
          smoothstep(-0.05, 0.35, scrub) * 0.85,
        );
    }
    if (h > t.snowLine + detail * 80) out.copy(this.c.snow);
    else if (h > t.snowLine - 80 + detail * 60 && slope < 0.9) out.lerp(this.c.snow, 0.5);
    return out.lerp(this.c.dirt, Math.max(0, -detail - 0.55) * 0.7);
  }

  /** True where grass tufts grow (not on beaches, rock, snow or cliffs). */
  grassy(x: number, y: number, h: number, slope: number): boolean {
    const t = this.theme;
    if (t.water && h < t.water.level + (t.sandBand ?? 2.5) + 0.3) return false;
    if (slope > 0.7 || h > t.rockLine - 20) return false;
    return this.field.detail(x, y) > -0.75;
  }
}

function buildTerrainGrid(
  field: TerrainField,
  e: World['extent'],
  maxVerts: number,
  colorer: TerrainColorer,
  floorZ: number,
  margin: number,
): { geometry: THREE.BufferGeometry; cell: number } {
  const w = e.maxX - e.minX;
  const h = e.maxY - e.minY;
  const nx = Math.max(16, Math.round(maxVerts * Math.min(1, w / Math.max(w, h))));
  const ny = Math.max(16, Math.round(maxVerts * Math.min(1, h / Math.max(w, h))));
  const stride = nx + 1;
  const heights = new Float32Array(stride * (ny + 1));
  const near = new Uint8Array(stride * (ny + 1));
  const xs = (i: number) => e.minX + (i / nx) * w;
  const ys = (j: number) => e.minY + (j / ny) * h;
  const cell = Math.max(w / nx, h / ny);
  const outer = corridorReach(cell);
  const fade = margin * 0.45;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = xs(i);
      const y = ys(j);
      const d = field.proximity(x, y).distance;
      near[j * stride + i] = d < GRID_HOLE ? 1 : 0;
      // Tuck the grid just under the corridor where they overlap, so they never flicker.
      const sink = d < outer ? 0.6 * (1 - smoothstep(outer - cell, outer, d)) : 0;
      // Lower the outer rim to the floor so the terrain never ends in a cliff.
      const edge = Math.min(x - e.minX, e.maxX - x, y - e.minY, e.maxY - y);
      const rim = smoothstep(0, fade, edge);
      const z = field.height(x, y) - sink;
      heights[j * stride + i] = floorZ + (z - floorZ) * rim;
    }
  }
  const pos = new Float32Array(stride * (ny + 1) * 3);
  const col = new Float32Array(stride * (ny + 1) * 3);
  const color = new THREE.Color();
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = j * stride + i;
      const z = heights[k];
      const dzx =
        heights[j * stride + Math.min(nx, i + 1)] - heights[j * stride + Math.max(0, i - 1)];
      const dzy =
        heights[Math.min(ny, j + 1) * stride + i] - heights[Math.max(0, j - 1) * stride + i];
      const slope = Math.hypot(dzx, dzy) / (2 * cell);
      pos.set([xs(i), z, -ys(j)], k * 3);
      colorer.color(xs(i), ys(j), z, slope, color);
      col.set([color.r, color.g, color.b], k * 3);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * stride + i;
      // Cells touching the road are cut out: a coarse triangle spanning the road would
      // rise above the tarmac on curves and slopes. The corridor covers the hole.
      if (near[a] || near[a + 1] || near[a + stride] || near[a + stride + 1]) continue;
      index.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return { geometry: geo, cell };
}

/** How far the corridor must reach to cover the grid's hole around the road. */
function corridorReach(cell: number): number {
  return Math.max(34, GRID_HOLE + cell * 1.5 + 6);
}

/** Corridor columns, both sides: dense at the verge, then widening to cover the grid hole. */
function corridorLaterals(cell: number): number[] {
  const side = [...CORRIDOR_LATERALS];
  const outer = corridorReach(cell);
  for (let l = 34; l < outer;) {
    l = Math.min(outer, l * 1.3);
    side.push(l);
  }
  return [...side.map((l) => -l).reverse(), ...side];
}

/** High-resolution strip of ground along the road, meeting the road edges exactly. */
function buildCorridor(
  track: RouteTrack,
  field: TerrainField,
  colorer: TerrainColorer,
  cell: number,
): THREE.BufferGeometry {
  const laterals = corridorLaterals(cell);
  const rows: number[] = [];
  for (let i = 0; i < track.count; i += 2) rows.push(i);
  if (rows[rows.length - 1] !== track.count - 1) rows.push(track.count - 1);
  const cols = laterals.length;
  const pos = new Float32Array(rows.length * cols * 3);
  // A vertex that is much closer to another part of the road (inside a hairpin, next to
  // a parallel leg) belongs to that part's corridor: drop its triangles here.
  const foreign = new Uint8Array(rows.length * cols);
  const col = new Float32Array(rows.length * cols * 3);
  const edge = new THREE.Color(field.map.theme.roadEdge);
  const color = new THREE.Color();
  rows.forEach((i, r) => {
    const heading = headingAt(track, i);
    const rx = Math.sin(heading);
    const ry = -Math.cos(heading);
    laterals.forEach((lat, c) => {
      const x = track.xs[i] + rx * lat;
      const y = track.ys[i] + ry * lat;
      const abs = Math.abs(lat);
      const verge = abs <= 5.4;
      if (!verge) {
        const d = field.proximity(x, y).distance;
        foreign[r * cols + c] = d < abs - 3 && d < GRID_HOLE ? 1 : 0;
      }
      const z = verge ? track.zs[i] - (abs < 4 ? 0.04 : abs < 5 ? 0.1 : 0.16) : field.height(x, y);
      pos.set([x, z, -y], (r * cols + c) * 3);
      colorer.color(x, y, z, Math.abs(z - track.zs[i]) / abs, color);
      if (abs < 4) color.copy(edge);
      else if (abs < 5) color.lerp(edge, 0.35);
      col.set([color.r, color.g, color.b], (r * cols + c) * 3);
    });
  });
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      if (foreign[a] || foreign[a + 1] || foreign[a + cols] || foreign[a + cols + 1]) continue;
      index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

export function headingAt(track: RouteTrack, i: number): number {
  const a = Math.max(0, i - 1);
  const b = Math.min(track.count - 1, i + 1);
  return Math.atan2(track.ys[b] - track.ys[a], track.xs[b] - track.xs[a]);
}

function roadMaterial(tex: RoadTextures, roughness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bump,
    bumpScale: 1.6,
    roughness,
    metalness: 0,
    envMapIntensity: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

function buildRoad(map: RouteMap, track: RouteTrack, quality: QualitySettings) {
  const surfaces = [roadMaterial(asphalt(map.theme), 0.88), roadMaterial(cobbles(), 0.75)];
  const cuts = map.sections.flatMap((s) => [
    Math.round((s.from * track.length) / track.step),
    Math.round((s.to * track.length) / track.step),
  ]);
  const bounds = [0, ...cuts, track.count - 1].sort((a, b) => a - b);
  const meshes: THREE.Mesh[] = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const m = new THREE.Mesh(
      ribbon(track, bounds[k], bounds[k + 1], ROAD_HALF_WIDTH, 0.03),
      surfaces[k % 2],
    );
    m.receiveShadow = quality.shadowMapSize > 0;
    meshes.push(m);
  }
  return {
    meshes,
    setWetness(w: number) {
      surfaces[0].roughness = 0.88 - w * 0.6;
      surfaces[1].roughness = 0.8 - w * 0.5;
      surfaces[0].envMapIntensity = surfaces[1].envMapIntensity = 0.6 + w * 1.2;
      surfaces.forEach((s) => s.color.setScalar(1 - w * 0.35));
    },
  };
}

function ribbon(
  track: RouteTrack,
  from: number,
  to: number,
  half: number,
  lift: number,
): THREE.BufferGeometry {
  const count = to - from + 1;
  const pos = new Float32Array(count * 6);
  const uv = new Float32Array(count * 4);
  for (let k = 0; k < count; k++) {
    const i = from + k;
    const heading = headingAt(track, i);
    const rx = Math.sin(heading) * half;
    const ry = -Math.cos(heading) * half;
    const z = track.zs[i] + lift;
    pos.set(
      [track.xs[i] - rx, z, -(track.ys[i] - ry), track.xs[i] + rx, z, -(track.ys[i] + ry)],
      k * 6,
    );
    const v = (i * track.step) / 16;
    uv.set([0, v, 1, v], k * 4);
  }
  const index: number[] = [];
  for (let k = 0; k < count - 1; k++) {
    const a = k * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Start/finish gantry plus a polka-dot "King of the Mountain" arch at the summit. */
function buildArches(map: RouteMap, track: RouteTrack, quality: QualitySettings): THREE.Object3D[] {
  const metal = new THREE.MeshStandardMaterial({ color: 0x2d3640, roughness: 0.4, metalness: 0.7 });
  const arch = (distance: number, texture: THREE.Texture, inflatable: boolean) => {
    const g = new THREE.Group();
    const s = track.sample(distance);
    g.position.set(s.x, s.z, -s.y);
    g.rotation.y = s.heading - Math.PI / 2;
    const bannerMat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 });
    if (inflatable) {
      // Inflatable arch: a half torus of fabric.
      const tube = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.7, 14, 40, Math.PI), bannerMat);
      g.add(tube);
    } else {
      for (const x of [-5, 5]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.4, 12), metal);
        pole.position.set(x, 3.2, 0);
        g.add(pole);
      }
      const banner = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.5, 0.25), bannerMat);
      banner.position.y = 6.2;
      g.add(banner);
    }
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    line.position.y = 0.05;
    g.add(line);
    g.traverse((o) => (o.castShadow = quality.shadowMapSize > 0));
    return g;
  };
  const checker = bannerTexture(CHECKER[0], CHECKER[1]);
  const objects: THREE.Object3D[] = [arch(1, checker, false)];
  if (!map.loop) objects.push(arch(track.length - 2, checker, false));
  if (track.totalAscent > 100) {
    let top = 0;
    for (let i = 1; i < track.count; i++) if (track.zs[i] > track.zs[top]) top = i;
    objects.push(arch(top * track.step, bannerTexture(POLKA[0], POLKA[1], true), true));
  }
  return objects;
}

/**
 * Two rings of distant mountains with a fractal silhouette. Not fogged by the scene fog:
 * their colours already carry aerial perspective (paler, bluer with distance, snow caps).
 */
function buildMountainRanges(map: RouteMap, e: World['extent'], baseZ: number): THREE.Mesh[] {
  const theme = map.theme;
  const horizon = theme.horizon;
  const cx = (e.minX + e.maxX) / 2;
  const cy = (e.minY + e.maxY) / 2;
  const radius = Math.min(7500, Math.hypot(e.maxX - e.minX, e.maxY - e.minY) / 2 + 400);
  const seed = seedFrom(map.id + 'ranges');
  const rng = new SeededRandom(seed);
  const fog = new THREE.Color(theme.fog);
  const sky = new THREE.Color(theme.skyHorizon);
  const snow = new THREE.Color(theme.snow);
  const segments = 720;
  return [
    { r: radius * 1.35, haze: 0.62, scale: 1.25 },
    { r: radius, haze: 0.38, scale: 1 },
  ].map((ring, layer) => {
    const pos: number[] = [];
    const col: number[] = [];
    const base = new THREE.Color(horizon.color)
      .lerp(fog, ring.haze)
      .lerp(sky, layer === 0 ? 0.15 : 0);
    const foot = base.clone().lerp(fog, 0.55);
    const offset = rng.range(0, 100);
    const noise = fractalNoise2D(seed + layer, 5);
    const hasSnow = theme.snowLine < Infinity;
    const span = (horizon.max - horizon.min) * ring.scale;
    const snowStart = horizon.min + span * 0.42;
    const snowDepth = span * 0.18;
    const snowHazed = snow.clone().lerp(fog, ring.haze * 0.6);
    const lineColor = new THREE.Color();
    const topColor = new THREE.Color();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const n = noise(Math.cos(a) * 3 + offset, Math.sin(a) * 3 + offset);
      const fine = noise(Math.cos(a) * 14 + offset, Math.sin(a) * 14 - offset);
      const ridged = Math.max(0, 1 - Math.abs(n) * 1.3) * 0.8 + (1 - Math.abs(fine)) * 0.2;
      let h = horizon.min + (horizon.max - horizon.min) * Math.pow(ridged, 2.2) * ring.scale;
      if (map.id === 'riviera') h *= smoothstep(-0.05, 0.35, Math.sin(a)); // open sea to the south
      const x = cx + Math.cos(a) * ring.r;
      const y = cy + Math.sin(a) * ring.r;
      const top = baseZ + h;
      // A fourth row at the snow line gives a horizontal snow cap instead of stripes.
      const line = Math.min(h, Math.max(h * 0.45 + 1, snowStart));
      pos.push(x, baseZ - 60, -y, x, baseZ + h * 0.45, -y, x, baseZ + line, -y, x, top, -y);
      const cap = hasSnow ? smoothstep(snowStart, snowStart + snowDepth, h) : 0;
      lineColor.copy(base).lerp(snowHazed, cap * 0.35);
      topColor.copy(base).lerp(snowHazed, cap);
      col.push(foot.r, foot.g, foot.b, base.r, base.g, base.b);
      col.push(lineColor.r, lineColor.g, lineColor.b, topColor.r, topColor.g, topColor.b);
    }
    const index: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 4;
      for (let k = 0; k < 3; k++) {
        index.push(a + k, a + 4 + k, a + k + 1, a + k + 1, a + 4 + k, a + 5 + k);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(index);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }),
    );
    mesh.renderOrder = -5;
    mesh.frustumCulled = false;
    return mesh;
  });
}
