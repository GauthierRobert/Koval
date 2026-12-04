import * as THREE from 'three';
import { RouteTrack } from '../engine/route-track';
import { SeededRandom, seedFrom } from '../engine/seeded-random';
import { RouteMap, SceneryKind } from '../maps/map-types';
import { buildLandmark, LandmarkObject } from './landmarks';
import { FOOTPRINT, sceneryVariants } from './prop-geometry';
import { QualitySettings } from './quality';
import { TerrainField } from './terrain-field';

/** Scatters scenery along the route with instancing, and places the map's landmarks. */

export interface Scenery {
  group: THREE.Group;
  animated: LandmarkObject[];
}

const ROAD_CLEARANCE = 6;
const ALIGNED: ReadonlySet<SceneryKind> = new Set(['fence', 'tulips']);
const FACING_ROAD: ReadonlySet<SceneryKind> = new Set(['house', 'chalet', 'villa', 'farm']);

export function buildScenery(
  map: RouteMap,
  track: RouteTrack,
  field: TerrainField,
  quality: QualitySettings,
): Scenery {
  const group = new THREE.Group();
  const rng = new SeededRandom(seedFrom(map.id + 'scenery'));
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const km = track.length / 1000;
  const waterLevel = map.theme.water?.level ?? -Infinity;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();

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
      m.compose(pos.set(x, z - 0.05, -y), q.setFromEuler(euler), scale.set(k, k, k));
      matrices[rng.int(0, variants.length - 1)].push(m.clone());
      placed++;
    }
    variants.forEach((geo, v) => {
      if (matrices[v].length === 0) {
        geo.dispose();
        return;
      }
      const mesh = new THREE.InstancedMesh(geo, material, matrices[v].length);
      matrices[v].forEach((mat, i) => mesh.setMatrixAt(i, mat));
      mesh.castShadow = quality.shadows && rule.kind !== 'tulips';
      mesh.computeBoundingSphere();
      group.add(mesh);
    });
  }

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
    object.root.scale.setScalar(landmark.scale ?? 1);
    object.root.traverse((o) => (o.castShadow = quality.shadows && landmark.kind !== 'peak'));
    group.add(object.root);
    if (object.animate) animated.push(object);
  }
  return { group, animated };
}
