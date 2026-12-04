import * as THREE from 'three';
import { RouteTrack } from '../engine/route-track';
import { SeededRandom, seedFrom } from '../engine/seeded-random';
import { RouteMap, SceneryKind } from '../maps/map-types';
import { buildLandmark, LandmarkObject } from './landmarks';
import { leafTextures } from './leaf-cards';
import { FOLIAGE, FOOTPRINT, merge, part, sceneryVariants, solidMaterial } from './prop-geometry';
import { QualitySettings } from './quality';
import { softShadow } from './surface-textures';
import { TerrainField } from './terrain-field';
import { ROAD_HALF_WIDTH } from './world-builder';

/** Scatters scenery along the route with instancing, and places the map's landmarks. */

export interface Scenery {
  group: THREE.Group;
  animated: LandmarkObject[];
  /** Wind in the trees. */
  update(time: number, wind: number): void;
}

const ROAD_CLEARANCE = 6;
const ALIGNED: ReadonlySet<SceneryKind> = new Set(['fence', 'tulips']);
const FACING_ROAD: ReadonlySet<SceneryKind> = new Set(['house', 'chalet', 'villa', 'farm']);
const NO_SHADOW_DECAL: ReadonlySet<SceneryKind> = new Set(['fence', 'tulips']);
const UP = new THREE.Vector3(0, 1, 0);

function foliageMaterial(
  uniforms: { windTime: THREE.IUniform; windStrength: THREE.IUniform },
  leaves = false,
) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.7,
    ...(leaves ? { map: leafTextures().map, alphaMap: leafTextures().alpha, alphaTest: 0.5 } : {}),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float windTime;\nuniform float windStrength;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
         {
           vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           float k = max(0.0, position.y - 1.2) * 0.022 * windStrength;
           float phase = windTime * 1.1 + ip.x * 0.05 + ip.z * 0.04;
           transformed.x += sin(phase) * k + sin(windTime * 3.7 + position.y * 2.0 + ip.x) * k * 0.25;
           transformed.z += cos(phase * 0.8) * k * 0.6;
         }
         #endif`,
      );
  };
  material.customProgramCacheKey = () => (leaves ? 'koval-leaves-v1' : 'koval-foliage-v1');
  return material;
}

export function buildScenery(
  map: RouteMap,
  track: RouteTrack,
  field: TerrainField,
  quality: QualitySettings,
): Scenery {
  const group = new THREE.Group();
  const rng = new SeededRandom(seedFrom(map.id + 'scenery'));
  const uniforms = { windTime: { value: 0 }, windStrength: { value: 1 } };
  const foliage = foliageMaterial(uniforms);
  const leafMaterial = foliageMaterial(uniforms, true);
  const solid = solidMaterial();
  const km = track.length / 1000;
  const waterLevel = map.theme.water?.level ?? -Infinity;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const decals: THREE.Matrix4[] = [];
  const normal = new THREE.Vector3();
  const decal = (x: number, y: number, z: number, radius: number) => {
    const hx = field.height(x + 1, y) - field.height(x - 1, y);
    const hy = field.height(x, y + 1) - field.height(x, y - 1);
    normal.set(-hx / 2, 1, hy / 2).normalize();
    q.setFromUnitVectors(UP, normal);
    decals.push(
      new THREE.Matrix4().compose(
        pos.set(x, z + 0.06, -y),
        q.clone(),
        scale.set(radius, 1, radius),
      ),
    );
  };

  for (const rule of map.scenery) {
    const variants = sceneryVariants(rule.kind);
    const matrices: THREE.Matrix4[][] = variants.map(() => []);
    const sides = rule.side ? 1 : 2;
    const target = Math.round(rule.perKm * km * sides * quality.sceneryDensity);
    let attempts = target * 3;
    let placed = 0;
    while (placed < target && attempts-- > 0) {
      const d = rng.range(0, track.length);
      const side = rule.side ?? (rng.chance(0.5) ? 1 : -1);
      const lateral = side * rng.range(rule.lateral[0], rule.lateral[1]);
      const s = track.sample(d);
      const x = s.x + Math.sin(s.heading) * lateral;
      const y = s.y - Math.cos(s.heading) * lateral;
      const footprint = FOOTPRINT[rule.kind];
      if (field.proximity(x, y).distance < ROAD_CLEARANCE + footprint) continue;
      const z = field.height(x, y);
      if (z < waterLevel + 0.4) continue;
      const k = rng.range(rule.scale?.[0] ?? 1, rule.scale?.[1] ?? 1);
      let yaw = rng.range(0, Math.PI * 2);
      if (ALIGNED.has(rule.kind)) yaw = s.heading;
      if (FACING_ROAD.has(rule.kind)) yaw = s.heading - Math.PI / 2 + (side > 0 ? Math.PI : 0);
      euler.set(0, yaw, 0);
      m.compose(
        pos.set(x, z - 0.05, -y),
        q.setFromEuler(euler),
        scale.set(k, k * rng.range(0.9, 1.12), k),
      );
      matrices[rng.int(0, variants.length - 1)].push(m.clone());
      if (!NO_SHADOW_DECAL.has(rule.kind)) decal(x, y, z, footprint * k * 1.5);
      placed++;
    }
    variants.forEach((variant, v) => {
      if (matrices[v].length === 0) {
        variant.solid.dispose();
        variant.leaves?.dispose();
        return;
      }
      const parts: [THREE.BufferGeometry, THREE.Material][] = [
        [variant.solid, FOLIAGE.has(rule.kind) ? foliage : solid],
      ];
      if (variant.leaves) parts.push([variant.leaves, leafMaterial]);
      for (const [geo, material] of parts) {
        const mesh = new THREE.InstancedMesh(geo, material, matrices[v].length);
        matrices[v].forEach((mat, i) => mesh.setMatrixAt(i, mat));
        mesh.castShadow = quality.sceneryShadows && rule.kind !== 'tulips';
        mesh.receiveShadow = quality.sceneryShadows;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    });
  }

  group.add(buildMarkerPosts(map, track));

  const animated: LandmarkObject[] = [];
  for (const landmark of map.landmarks) {
    const object = buildLandmark(landmark.kind);
    const s = track.sample(landmark.at * track.length);
    const x = s.x + Math.sin(s.heading) * landmark.lateral;
    const y = s.y - Math.cos(s.heading) * landmark.lateral;
    let z = landmark.kind === 'peak' ? track.bounds.minZ - 150 : field.height(x, y);
    if (landmark.kind === 'boat') z = Math.max(z, waterLevel) + (z < waterLevel ? 0 : 0.2);
    object.root.position.set(x, z, -y);
    object.root.rotation.y =
      s.heading - Math.PI / 2 + (landmark.lateral > 0 ? Math.PI / 2 : -Math.PI / 2);
    let scale = landmark.scale ?? 1;
    // Mountains must stay well clear of the road wherever the route winds.
    if (landmark.kind === 'peak')
      scale = Math.min(scale, (0.6 * distanceToRoute(track, x, y)) / (1040 * 1.22));
    object.root.scale.setScalar(scale);
    object.root.traverse(
      (o) => (o.castShadow = quality.sceneryShadows && landmark.kind !== 'peak'),
    );
    group.add(object.root);
    if (object.animate) animated.push(object);
    if (landmark.kind !== 'peak' && landmark.kind !== 'boat' && z > waterLevel)
      decal(x, y, z, 7 * (landmark.scale ?? 1));
  }

  if (decals.length) {
    const shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        alphaMap: softShadow(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
      decals.length,
    );
    decals.forEach((d, i) => shadows.setMatrixAt(i, d));
    shadows.computeBoundingSphere();
    shadows.renderOrder = 1;
    group.add(shadows);
  }

  return {
    group,
    animated,
    update(time, wind) {
      uniforms.windTime.value = time;
      uniforms.windStrength.value = wind;
    },
  };
}

function distanceToRoute(track: RouteTrack, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < track.count; i += 4)
    best = Math.min(best, Math.hypot(track.xs[i] - x, track.ys[i] - y));
  return best;
}

/** White roadside posts with reflectors every 50 m, as on real European roads. */
function buildMarkerPosts(map: RouteMap, track: RouteTrack): THREE.InstancedMesh {
  const geo = merge([
    part(new THREE.BoxGeometry(0.1, 1.0, 0.12), 0xf2f2f0, { y: 0.5 }),
    part(new THREE.BoxGeometry(0.11, 0.22, 0.05), 0x1a1a1a, { y: 0.82, z: -0.04 }),
    part(new THREE.BoxGeometry(0.06, 0.08, 0.02), 0xff8a00, { y: 0.82, z: -0.07 }),
  ]);
  const spacing = 50;
  const count = Math.floor(track.length / spacing) * 2;
  const mesh = new THREE.InstancedMesh(geo, solidMaterial(), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  let n = 0;
  const onCobbles = (d: number) =>
    map.sections.some((s) => d >= s.from * track.length && d <= s.to * track.length);
  for (let d = spacing / 2; d < track.length && n < count - 1; d += spacing) {
    if (onCobbles(d)) continue;
    const s = track.sample(d);
    for (const side of [-1, 1]) {
      const lateral = side * (ROAD_HALF_WIDTH + 0.9);
      const x = s.x + Math.sin(s.heading) * lateral;
      const y = s.y - Math.cos(s.heading) * lateral;
      e.set(0, s.heading - Math.PI / 2 + (side > 0 ? 0 : Math.PI), 0);
      m.compose(p.set(x, s.z - 0.1, -y), q.setFromEuler(e), one);
      mesh.setMatrixAt(n++, m);
    }
  }
  mesh.count = n;
  mesh.computeBoundingSphere();
  return mesh;
}
