import * as THREE from 'three';
import { RouteTrack } from '../engine/route-track';
import { SeededRandom, seedFrom } from '../engine/seeded-random';
import { MapTheme, RouteMap } from '../maps/map-types';
import { QualitySettings } from './quality';
import { TerrainField } from './terrain-field';
import { merge, part } from './prop-geometry';

/**
 * Static world geometry: sky, terrain, road, water, clouds, horizon.
 * Route coordinates (x east, y north, z up) map to Three.js as (x, z, -y).
 */

export interface World {
  group: THREE.Group;
  sky: THREE.Mesh;
  clouds: THREE.InstancedMesh;
  water?: THREE.Mesh;
  /** Ground level where the terrain mesh ends (for keeping the camera above ground). */
  extent: { minX: number; maxX: number; minY: number; maxY: number };
}

const CORRIDOR_LATERALS = [-34, -24, -16, -10, -6, -4.4, -3.4, 3.4, 4.4, 6, 10, 16, 24, 34];
const ROAD_HALF_WIDTH = 3.2;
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
  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  const colorer = new TerrainColorer(theme, field);
  const terrain = new THREE.Mesh(
    buildTerrainGrid(field, extent, quality.terrainGrid, colorer),
    terrainMat,
  );
  terrain.receiveShadow = quality.shadows;
  const corridor = new THREE.Mesh(buildCorridor(track, field, colorer), terrainMat);
  corridor.receiveShadow = quality.shadows;
  group.add(terrain, corridor, ...buildRoad(map, track, quality), ...buildArches(map, track));

  const skirt = new THREE.Mesh(
    new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(theme.grass).lerp(new THREE.Color(theme.fog), 0.4),
    }),
  );
  skirt.position.y = b.minZ - 40;
  group.add(skirt);

  let water: THREE.Mesh | undefined;
  if (theme.water) {
    water = new THREE.Mesh(
      new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: theme.water.color,
        shininess: 90,
        specular: 0x99ccee,
        transparent: true,
        opacity: 0.92,
      }),
    );
    water.position.y = theme.water.level;
    group.add(water);
  }

  group.add(buildBackdrop(map, extent, b.minZ));
  const clouds = buildClouds(map, extent, b.maxZ, quality.clouds);
  const sky = buildSky(theme, theme.fogFar * quality.viewDistance * 3.6);
  group.add(clouds, sky);
  return { group, sky, clouds, water, extent };
}

class TerrainColorer {
  private readonly c = {
    grass: new THREE.Color(),
    grassAlt: new THREE.Color(),
    dirt: new THREE.Color(),
    rock: new THREE.Color(),
    snow: new THREE.Color(),
    sand: new THREE.Color(),
  };
  private readonly tmp = new THREE.Color();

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
  }

  color(x: number, y: number, h: number, slope: number, out: THREE.Color): THREE.Color {
    const detail = this.field.detail(x, y);
    out.copy(this.c.grass).lerp(this.c.grassAlt, (detail + 1) / 2);
    const t = this.theme;
    if (t.water && h < t.water.level + (t.sandBand ?? 2.5))
      return out.copy(this.c.sand).lerp(this.c.dirt, h < t.water.level ? 0.4 : 0);
    if (slope > 0.6) out.lerp(this.c.rock, smoothstep(0.6, 1.1, slope));
    if (h > t.rockLine + detail * 50) out.lerp(this.c.rock, 0.85);
    if (h > t.snowLine + detail * 80) out.copy(this.c.snow);
    else if (h > t.snowLine - 80 + detail * 60 && slope < 0.9) out.lerp(this.c.snow, 0.5);
    return out.lerp(this.tmp.copy(this.c.dirt), Math.max(0, -detail - 0.6) * 0.8);
  }
}

function buildTerrainGrid(
  field: TerrainField,
  e: World['extent'],
  maxVerts: number,
  colorer: TerrainColorer,
): THREE.BufferGeometry {
  const w = e.maxX - e.minX;
  const h = e.maxY - e.minY;
  const nx = Math.max(16, Math.round(maxVerts * Math.min(1, w / Math.max(w, h))));
  const ny = Math.max(16, Math.round(maxVerts * Math.min(1, h / Math.max(w, h))));
  const heights = new Float32Array((nx + 1) * (ny + 1));
  const xs = (i: number) => e.minX + (i / nx) * w;
  const ys = (j: number) => e.minY + (j / ny) * h;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = xs(i);
      const y = ys(j);
      const p = field.proximity(x, y);
      // Sink the coarse grid under the detailed road corridor so it never pokes through.
      const sink = isFinite(p.distance) ? 4 * (1 - smoothstep(24, 34, p.distance)) : 0;
      heights[j * (nx + 1) + i] = field.height(x, y) - sink;
    }
  }
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  const cell = w / nx;
  const vertex = (i: number, j: number) => {
    const z = heights[j * (nx + 1) + i];
    const dzx =
      heights[j * (nx + 1) + Math.min(nx, i + 1)] - heights[j * (nx + 1) + Math.max(0, i - 1)];
    const dzy =
      heights[Math.min(ny, j + 1) * (nx + 1) + i] - heights[Math.max(0, j - 1) * (nx + 1) + i];
    const slope = Math.hypot(dzx, dzy) / (2 * cell);
    positions.push(xs(i), z, -ys(j));
    colorer.color(xs(i), ys(j), z, slope, color);
    colors.push(color.r, color.g, color.b);
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      vertex(i, j);
      vertex(i + 1, j);
      vertex(i, j + 1);
      vertex(i + 1, j);
      vertex(i + 1, j + 1);
      vertex(i, j + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** High-resolution strip of ground along the road, matching the road edges exactly. */
function buildCorridor(
  track: RouteTrack,
  field: TerrainField,
  colorer: TerrainColorer,
): THREE.BufferGeometry {
  const step = 2; // every 10 m
  const rows: number[] = [];
  for (let i = 0; i < track.count; i += step) rows.push(i);
  if (rows[rows.length - 1] !== track.count - 1) rows.push(track.count - 1);
  const cols = CORRIDOR_LATERALS.length;
  const pos = new Float32Array(rows.length * cols * 3);
  const col = new Float32Array(rows.length * cols * 3);
  const edge = new THREE.Color(field.map.theme.roadEdge);
  const color = new THREE.Color();
  rows.forEach((i, r) => {
    const heading = headingAt(track, i);
    const rx = Math.sin(heading);
    const ry = -Math.cos(heading);
    CORRIDOR_LATERALS.forEach((lat, c) => {
      const x = track.xs[i] + rx * lat;
      const y = track.ys[i] + ry * lat;
      const shoulder = Math.abs(lat) <= 4.4;
      const z = shoulder ? track.zs[i] - (Math.abs(lat) > 3.5 ? 0.12 : 0.04) : field.height(x, y);
      const k = (r * cols + c) * 3;
      pos.set([x, z, -y], k);
      if (shoulder) color.copy(edge);
      else colorer.color(x, y, z, Math.abs(z - track.zs[i]) / Math.abs(lat), color);
      col.set([color.r, color.g, color.b], k);
    });
  });
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b2 = a + cols;
      index.push(a, a + 1, b2, a + 1, b2 + 1, b2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

export function headingAt(track: RouteTrack, i: number): number {
  const a = Math.max(0, i - 1);
  const b = Math.min(track.count - 1, i + 1);
  return Math.atan2(track.ys[b] - track.ys[a], track.xs[b] - track.xs[a]);
}

function roadTexture(theme: MapTheme, cobbles: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(theme.road);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 128, 256);
  const rng = new SeededRandom(cobbles ? 7 : 3);
  if (cobbles) {
    for (let y = 0; y < 256; y += 12) {
      for (let x = (y / 12) % 2 ? -8 : 0; x < 128; x += 16) {
        const shade = 70 + rng.int(0, 40);
        ctx.fillStyle = `rgb(${shade + 10},${shade + 5},${shade})`;
        ctx.fillRect(x + 1, y + 1, 14, 10);
      }
    }
  } else {
    for (let n = 0; n < 900; n++) {
      const shade = rng.int(-18, 18);
      ctx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${Math.abs(shade) / 120})`;
      ctx.fillRect(rng.int(0, 127), rng.int(0, 255), 2, 2);
    }
    const line = `#${new THREE.Color(theme.roadLine).getHexString()}`;
    ctx.fillStyle = line;
    ctx.fillRect(4, 0, 4, 256);
    ctx.fillRect(120, 0, 4, 256);
    ctx.fillRect(62, 0, 4, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRoad(map: RouteMap, track: RouteTrack, quality: QualitySettings): THREE.Mesh[] {
  const asphalt = new THREE.MeshLambertMaterial({
    map: roadTexture(map.theme, false),
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const cobbles = new THREE.MeshLambertMaterial({
    map: roadTexture(map.theme, true),
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const cuts = map.sections.flatMap((s) => [
    Math.round((s.from * track.length) / track.step),
    Math.round((s.to * track.length) / track.step),
  ]);
  const bounds = [0, ...cuts, track.count - 1].sort((a, b) => a - b);
  const meshes: THREE.Mesh[] = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const isCobbles = k % 2 === 1;
    const m = new THREE.Mesh(
      ribbon(track, bounds[k], bounds[k + 1], ROAD_HALF_WIDTH, 0.03),
      isCobbles ? cobbles : asphalt,
    );
    m.receiveShadow = quality.shadows;
    meshes.push(m);
  }
  return meshes;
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
    const v = (i * track.step) / 12;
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

function checkerTexture(a: string, b: string, polka = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = b;
  for (let x = 0; x < 128; x += 8) {
    for (let y = 0; y < 32; y += 8) {
      if (polka) {
        ctx.beginPath();
        ctx.arc(x + 4, y + 4, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if ((x + y) % 16 === 0) ctx.fillRect(x, y, 8, 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Start/finish gantry plus a polka-dot "King of the Mountain" arch at the summit. */
function buildArches(map: RouteMap, track: RouteTrack): THREE.Object3D[] {
  const arch = (distance: number, texture: THREE.Texture) => {
    const g = new THREE.Group();
    const s = track.sample(distance);
    g.position.set(s.x, s.z, -s.y);
    g.rotation.y = s.heading - Math.PI / 2;
    const poleGeo = merge([
      part(new THREE.BoxGeometry(0.4, 6, 0.4), 0x37474f, { x: -4.4, y: 3 }),
      part(new THREE.BoxGeometry(0.4, 6, 0.4), 0x37474f, { x: 4.4, y: 3 }),
    ]);
    g.add(new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 1.4, 0.2),
      new THREE.MeshLambertMaterial({ map: texture }),
    );
    banner.position.y = 6;
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 1).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: texture, polygonOffset: true, polygonOffsetFactor: -4 }),
    );
    line.position.y = 0.05;
    g.add(banner, line);
    return g;
  };
  const checker = checkerTexture('#ffffff', '#111111');
  const objects: THREE.Object3D[] = [arch(1, checker)];
  if (!map.loop) objects.push(arch(track.length - 2, checker));
  if (track.totalAscent > 100) {
    let top = 0;
    for (let i = 1; i < track.count; i++) if (track.zs[i] > track.zs[top]) top = i;
    objects.push(arch(top * track.step, checkerTexture('#ffffff', '#d32f2f', true)));
  }
  return objects;
}

function buildBackdrop(map: RouteMap, e: World['extent'], baseZ: number): THREE.InstancedMesh {
  const rng = new SeededRandom(seedFrom(map.id + 'backdrop'));
  const cx = (e.minX + e.maxX) / 2;
  const cy = (e.minY + e.maxY) / 2;
  const radius = Math.hypot(e.maxX - e.minX, e.maxY - e.minY) / 2 + 300;
  const horizon = map.theme.horizon;
  const count = 44;
  const color = new THREE.Color(horizon.color).lerp(new THREE.Color(map.theme.fog), 0.3);
  const geo = merge([part(new THREE.ConeGeometry(1, 1, 6), color.getHex(), { y: 0.5 })]);
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    count,
  );
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng.range(-0.05, 0.05);
    if (map.theme.water && map.id === 'riviera' && Math.sin(a) < 0.1) continue;
    const r = radius + rng.range(0, 600);
    const height = rng.range(horizon.min, horizon.max);
    const width = Math.max(height * rng.range(1.6, 2.6), 180);
    m.compose(
      new THREE.Vector3(cx + Math.cos(a) * r, baseZ - 30, -(cy + Math.sin(a) * r)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, Math.PI), 0)),
      new THREE.Vector3(width, height, width),
    );
    mesh.setMatrixAt(n++, m);
  }
  mesh.count = n;
  return mesh;
}

function buildClouds(
  map: RouteMap,
  e: World['extent'],
  topZ: number,
  count: number,
): THREE.InstancedMesh {
  const rng = new SeededRandom(seedFrom(map.id + 'clouds'));
  const geo = merge([
    part(new THREE.IcosahedronGeometry(1, 0), 0xffffff, { sy: 0.45 }),
    part(new THREE.IcosahedronGeometry(0.7, 0), 0xffffff, { x: 0.9, y: 0.1, sy: 0.45 }),
    part(new THREE.IcosahedronGeometry(0.6, 0), 0xf4f7fb, { x: -0.9, y: 0.05, sy: 0.4 }),
  ]);
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x666666 }),
    Math.max(1, count),
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const s = rng.range(40, 110);
    m.compose(
      new THREE.Vector3(
        rng.range(e.minX, e.maxX),
        topZ + rng.range(220, 480),
        -rng.range(e.minY, e.maxY),
      ),
      new THREE.Quaternion(),
      new THREE.Vector3(s, s, s * rng.range(0.6, 1)),
    );
    mesh.setMatrixAt(i, m);
  }
  mesh.count = count;
  mesh.frustumCulled = false;
  return mesh;
}

function buildSky(theme: MapTheme, radius: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(theme.skyTop) },
      horizon: { value: new THREE.Color(theme.skyHorizon) },
    },
    vertexShader: `varying float vHeight;
      void main() {
        vHeight = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying float vHeight;
      void main() {
        float t = pow(clamp(vHeight, 0.0, 1.0), 0.55);
        gl_FragColor = vec4(mix(horizon, top, t), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 12), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}
