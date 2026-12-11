/**
 * Turns a route of the game into the road the sketch draws: the track sampled every few
 * metres, the terrain classed (open, hillside, rock, snow), and the route's own scenery and
 * landmarks placed along it, with the fans, flags and signs of its climbs. Runs on the page
 * (it reads the route catalogue); the result is plain data for the drawing engine.
 * Deterministic: a route always gets the same landscape.
 */
import { Climb } from '../engine/climb-segments';
import { RouteTrack, emptySample } from '../engine/route-track';
import { SeededRandom, seedFrom } from '../engine/seeded-random';
import { LandmarkKind, MapId, RouteMap, SceneryKind } from '../maps/map-types';
import {
  AHEAD_M,
  Course,
  POLE_EVERY_M,
  Placed,
  ROAD_HALF_M,
  SAMPLE_M,
  TERRAIN_M,
  Terrain,
} from './sketch-course';
import { LOOKS, Look } from './sketch-looks';
import type { SpriteKind } from './sketch-sprites';

/** The route's scenery in the sketch's own drawings (a fence is drawn with the road). */
const SCENERY: Record<SceneryKind, SpriteKind | null> = {
  pine: 'pine',
  oak: 'oak',
  poplar: 'poplar',
  palm: 'palm',
  cypress: 'cypress',
  bush: 'bush',
  rock: 'rock',
  tulips: 'tulips',
  house: 'house',
  cabin: 'chalet',
  cactus: 'cactus',
  vines: 'vines',
  chalet: 'chalet',
  villa: 'villa',
  farm: 'cottage',
  cow: 'cow',
  sheep: 'sheep',
  haybale: 'bale',
  umbrella: 'umbrella',
  fence: null,
};

const LANDMARKS: Record<LandmarkKind, SpriteKind> = {
  windmill: 'windmill',
  lighthouse: 'lighthouse',
  church: 'church',
  skiLift: 'skilift',
  castle: 'castle',
  peak: 'peak',
  boat: 'boat',
  bakery: 'bakery',
};

/**
 * A few nods to films for the attentive rider, one or two per route: a round green door
 * in a hillock, a fin in the bay, a volleyball with a handprint left on the beach, an old
 * motorhome in the desert, a black slab in the grass, red shoes on the verge, a bench with a
 * box of chocolates, a letterbox spilling letters, an iceberg, a hat and whip on a rock. `at` is a share of the route.
 */
const EASTER_EGGS: Partial<
  Record<MapId, { kind: SpriteKind; at: number; lateral: number; where?: 'sea' | 'beach' }[]>
> = {
  polder: [
    { kind: 'hobbithole', at: 0.37, lateral: 16 },
    { kind: 'shoes', at: 0.68, lateral: 4.6 },
  ],
  ardennes: [
    { kind: 'mailbox', at: 0.3, lateral: 5.5 },
    { kind: 'hobbithole', at: 0.62, lateral: 14 },
  ],
  riviera: [
    { kind: 'fin', at: 0.31, lateral: 0, where: 'sea' },
    { kind: 'ball', at: 0.56, lateral: 0, where: 'beach' },
  ],
  fjord: [
    { kind: 'iceberg', at: 0.4, lateral: 0, where: 'sea' },
    { kind: 'fin', at: 0.71, lateral: 0, where: 'sea' },
  ],
  toscana: [{ kind: 'bench', at: 0.5, lateral: -6 }],
  mesa: [
    { kind: 'camper', at: 0.44, lateral: -17 },
    { kind: 'fedora', at: 0.65, lateral: 7 },
    { kind: 'monolith', at: 0.83, lateral: 22 },
  ],
  alpine: [{ kind: 'monolith', at: 0.52, lateral: 13 }],
};

/** Drawings that stand right by the road whatever the route says. */
const SHIRTS = ['#d8452f', '#f2c230', '#3f7fbf', '#5c8f55', '#e9a3ad', '#f6f1e6'];
/** Routes spread their scenery over hundreds of metres: the drawing keeps it closer. */
const SPREAD = 0.32;
const FARTHEST_M = 60;
/** Share of the route's scenery density kept: a drawing reads from far, a few are enough. */
const DENSITY = 0.55;
const FANS_OVER_M = 260;
/** The start arch stands a little way down the road: the riders set off toward it. */
const ARCH_AT_M = 32;

export interface RouteLabels {
  /** Written on the arch over the start line. */
  start: string;
}

export function buildCourse(
  map: RouteMap,
  track: RouteTrack,
  climbs: readonly Climb[],
  labels: RouteLabels,
): Course {
  const length = track.length;
  const n = Math.ceil((length + AHEAD_M) / SAMPLE_M) + 1;
  const z = new Float32Array(n);
  const heading = new Float64Array(n);
  const lateral = new Float64Array(n);
  const s = emptySample();
  let last = 0;
  for (let i = 0; i < n; i++) {
    const d = i * SAMPLE_M;
    const past = !track.loop && d > length;
    track.sample(past ? length : d, s);
    z[i] = s.z;
    // The track's heading turns left when it grows; the screen's grows to the right.
    const h = -s.heading;
    if (i === 0) heading[0] = h;
    else {
      // Summed, never wrapped: a loop comes back a full turn later, not to where it began.
      let turn = past ? 0 : h - last;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      heading[i] = heading[i - 1] + turn;
      lateral[i] = lateral[i - 1] + ((heading[i - 1] + heading[i]) / 2) * SAMPLE_M;
    }
    last = h;
  }
  const look = LOOKS[map.id];
  const course: Course = {
    id: map.id,
    length,
    loop: track.loop,
    z,
    heading,
    lateral,
    terrain: classify(map, track),
    cobbles: map.sections
      .filter((section) => section.kind === 'cobbles')
      .map((section) => [section.from * length, section.to * length]),
    scenery: [],
    look,
  };
  course.scenery = place(map, course, climbs, labels);
  return course;
}

function classify(map: RouteMap, track: RouteTrack): Uint8Array {
  const n = Math.ceil((track.length + AHEAD_M) / TERRAIN_M) + 1;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = i * TERRAIN_M;
    const altitude = track.elevationAt(d);
    let steep = 0;
    for (let k = -2; k <= 2; k++) steep += Math.abs(track.gradientAt(d + k * TERRAIN_M)) / 5;
    out[i] =
      altitude >= map.theme.snowLine
        ? Terrain.Snow
        : altitude >= map.theme.rockLine
          ? Terrain.Rock
          : steep > 0.03
            ? Terrain.Slopes
            : Terrain.Open;
  }
  return out;
}

/** True when a drawing at `lateral` would stand in the route's water. */
function inWater(look: Look, lateral: number): boolean {
  const w = look.water;
  if (!w || Math.sign(lateral) !== w.side) return false;
  const out = Math.abs(lateral);
  return out > w.from - 1.5 && (w.to === null || out < w.to + 1.5);
}

function place(
  map: RouteMap,
  course: Course,
  climbs: readonly Climb[],
  labels: RouteLabels,
): Placed[] {
  const { length, look } = course;
  const rng = new SeededRandom(seedFrom(map.id));
  const out: Placed[] = [];
  const add = (item: Placed) => {
    if (
      item.kind !== 'boat' &&
      item.kind !== 'fin' &&
      item.kind !== 'iceberg' &&
      inWater(look, item.lateral)
    )
      return;
    out.push(item);
  };
  for (const rule of map.scenery) {
    const kind = SCENERY[rule.kind];
    if (!kind) continue;
    const [lo, hi] = rule.lateral;
    const near = Math.max(ROAD_HALF_M + 1.6, lo * 0.5);
    const span = Math.max(2, (hi - lo) * SPREAD);
    const [s0, s1] = rule.scale ?? [0.8, 1.2];
    for (const side of rule.side ? [rule.side] : [-1, 1]) {
      const gap = 1000 / (rule.perKm * DENSITY);
      for (let d = rng.next() * gap; d < length; d += gap * (0.5 + rng.next())) {
        // Most stand near the road, a few far out.
        const lateral = side * Math.min(FARTHEST_M, near + rng.next() * rng.next() * span);
        add({ d, kind, size: s0 + rng.next() * (s1 - s0), lateral });
      }
    }
  }
  for (const mark of map.landmarks) {
    const kind = LANDMARKS[mark.kind];
    const side = Math.sign(mark.lateral) || 1;
    let lateral = side * Math.max(9, Math.abs(mark.lateral) * 0.55);
    if (kind === 'peak') lateral = side * 330;
    if (kind === 'boat') {
      if (!look.water) continue;
      lateral =
        look.water.side *
        (look.water.to === null ? look.water.from + 16 : (look.water.from + look.water.to) / 2);
    }
    add({ d: mark.at * length, kind, size: mark.scale ?? 1, lateral });
  }
  for (const egg of EASTER_EGGS[map.id] ?? []) {
    const w = look.water;
    let lateral = egg.lateral;
    if (egg.where === 'sea' || egg.where === 'beach') {
      if (!w) continue;
      lateral = w.side * (egg.where === 'sea' ? w.from + 14 : w.from - 3);
    }
    add({ d: egg.at * length, kind: egg.kind, size: 1, lateral });
  }
  for (const climb of climbs) {
    const km = ((climb.end - climb.start) / 1000).toFixed(1);
    const label = `↗ ${km} km · ${Math.round(climb.gradient * 100)}%`;
    add({ d: climb.start, kind: 'sign', size: 1, lateral: ROAD_HALF_M + 0.8, label });
    add({ d: climb.end - 3, kind: 'flag', size: 1, lateral: ROAD_HALF_M + 1.2, color: '#d8452f' });
    // The crowd thickens toward the top.
    for (let d = Math.max(climb.start, climb.end - FANS_OVER_M); d < climb.end - 6;) {
      const side = rng.next() < 0.5 ? -1 : 1;
      const lateral = side * (ROAD_HALF_M + 0.9 + rng.next() * 1.4);
      add({ d, kind: 'fan', size: 0.9 + rng.next() * 0.2, lateral, color: rng.pick(SHIRTS) });
      d += 4 + rng.next() * 18 * ((climb.end - d) / FANS_OVER_M);
    }
  }
  // Wild flowers by the road wherever it is not rock or snow.
  for (let d = 40 + rng.next() * 60; d < length; d += 50 + rng.next() * 110) {
    if (course.terrain[Math.floor(d / TERRAIN_M)] > Terrain.Slopes) continue;
    const side = rng.next() < 0.5 ? -1 : 1;
    add({
      d,
      kind: 'flowers',
      size: 0.8 + rng.next() * 0.5,
      lateral: side * (ROAD_HALF_M + 1 + rng.next() * 1.5),
    });
  }
  if (look.poles)
    for (let d = 20; d < length; d += POLE_EVERY_M)
      if (course.terrain[Math.floor(d / TERRAIN_M)] === Terrain.Open)
        add({ d, kind: 'pole', size: 1, lateral: -(ROAD_HALF_M + 4.5) });
  // A red-capped stone at every kilometre, on the right.
  for (let km = 1; km * 1000 < length; km++)
    add({
      d: km * 1000,
      kind: 'milestone',
      size: 1,
      lateral: ROAD_HALF_M + 1.4,
      label: String(km),
    });
  add({ d: ARCH_AT_M, kind: 'arch', size: 1, lateral: 0, label: labels.start });
  out.sort((a, b) => a.d - b.d);
  // What the camera sees past the line of a loop is the start of the next lap.
  const ahead = course.loop
    ? out.filter((item) => item.d < AHEAD_M).map((item) => ({ ...item, d: item.d + length }))
    : [];
  return [...out, ...ahead];
}
