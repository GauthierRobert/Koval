/**
 * Turns the ride's road into the stretch the sketch draws: the road around the rider sampled
 * every few metres, the terrain classed (open, hillside, rock, snow), the colours of the
 * regions it crosses (blended over the middle of a road joining two of them, so a country
 * never starts at a line), and what stands along it: the regions' scenery and landmarks,
 * the fans, flags and signs of the climbs, signposts and side roads at the junctions.
 *
 * Each road's own decor is made once per direction and remembered (a handful of roads at a
 * time): rebuilding the stretch as the ride goes on costs little. Deterministic: a road
 * always gets the same landscape. Runs on the page; the result is plain data.
 */
import { Leg, Turn, WorldRoute } from '../engine/world-route';
import { SeededRandom, seedFrom } from '../engine/seeded-random';
import { decimalIn, percentIn } from '../game-typography';
import { climbFigures, MonumentClimb, monumentClimb } from '../maps/world/monument-climbs';
import { departureHeading } from '../maps/world/road-design';
import { WORLD_INDEX } from '../maps/world/world-map';
import { REGIONS } from '../maps/world/world-regions';
import { Region, RegionId } from '../maps/world/world-types';
import {
  Branch,
  Course,
  LookZone,
  POLE_EVERY_M,
  Placed,
  ROAD_HALF_M,
  SAMPLE_M,
  TERRAIN_M,
  Terrain,
  headingAt,
  onSideRoad,
} from './sketch-course';
import { Look, blendLook } from './sketch-looks';
import type { SpriteKind } from './sketch-sprites';

const SHIRTS = ['#d8452f', '#f2c230', '#3f7fbf', '#5c8f55', '#e9a3ad', '#f6f1e6'];
/** Regions spread their scenery over hundreds of metres: the drawing keeps it closer. */
const SPREAD = 0.32;
const FARTHEST_M = 60;
/**
 * The full landscape (the renderer's `Detail.rich`) plants the region's scenery again far
 * out in the fields, between these distances from the road, in clumps: copses, lines of
 * trees, a herd, a hamlet. `RICH_DENSITY` clumps for each drawing by the road, each of
 * `RICH_CLUMP` drawings spread over `RICH_CLUMP_M` metres. They are small on screen (far
 * away, or passing at the edge of the picture): many copies of drawings already on the
 * sheet, which is what costs least.
 */
const RICH_FROM_M = 64;
const RICH_TO_M = 250;
const RICH_DENSITY = 1.5;
const RICH_CLUMP = [2, 6] as const;
const RICH_CLUMP_M = 34;
/**
 * Half the width of what some drawings set on the ground, metres at size 1: the roots of a
 * kapok, a block of ice, the skirt of a fir. They stand at least that far from the road's
 * edge, or they would sit on the road itself. A tree on a trunk needs none: its crown may
 * well hang over the road.
 */
export const FOOT_M: Partial<Record<SpriteKind, number>> = {
  kapok: 8.4,
  cumulus: 4.8,
  serac: 4.1,
  pine: 3.5,
  crater: 2.4,
  igloo: 2.1,
  bush: 1.4,
  rock: 0.9,
};
/** Clear ground between the road's edge and the foot of what stands by it, metres. */
const FOOT_CLEAR_M = 0.9;
/** Share of the scenery density kept: a drawing reads from far, a few are enough. */
const DENSITY = 0.55;
const FANS_OVER_M = 260;
const FAMOUS_FANS_OVER_M = 600;
/** The banner of a famous climb stands this far before the place at its top. */
const SUMMIT_ARCH_M = 30;
const FLAG_RED = '#d8452f';
/** The start arch stands a little way down the road: the riders set off toward it. */
const ARCH_AT_M = 32;
/** The stretch starts this far behind the rider (the camera, grandma behind, a passed banner). */
const BEHIND_M = 400;
/** A road between two regions changes colour between these shares of its length... */
const BLEND_FROM = 0.3;
const BLEND_TO = 0.7;
/** ...in this many steps. */
const BLEND_STEPS = 7;
/** Things that only stand in water, and arches that span the road. */
const IN_WATER: ReadonlySet<SpriteKind> = new Set(['boat', 'fin', 'iceberg']);
const ARCHES: ReadonlySet<SpriteKind> = new Set(['icearch', 'coralarch', 'rainbow', 'torii']);
/** Wild flowers by the road, where flowers grow. */
const FLOWERY: ReadonlySet<RegionId> = new Set([
  'polder',
  'ardennes',
  'toscana',
  'riviera',
  'alpine',
  'fjord',
  'jungle',
  'flanders',
  'lario',
  'highlands',
  'sakura',
]);
const ARROWS: Record<Turn, string> = { left: '↰', straight: '↑', right: '↱', back: '↶' };

export interface RouteLabels {
  /** Written on the arch over the start line. */
  start: string;
  /** The rider's language, for the figures on the climbs' signs (default: English). */
  lang?: string;
}

/**
 * The stretch of `route` to draw around `riderD`. `prev`, the stretch drawn so far, keeps the
 * road's heading continuous (the panorama turns with it).
 */
export function buildCourse(
  id: string,
  route: WorldRoute,
  riderD: number,
  labels: RouteLabels,
  prev: Course | null = null,
): Course {
  const origin = Math.max(0, Math.floor((riderD - BEHIND_M) / SAMPLE_M) * SAMPLE_M);
  const end = route.end;
  const n = Math.max(2, Math.ceil((end - origin) / SAMPLE_M) + 1);
  const z = new Float32Array(n);
  const raw = new Float64Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const s = route.sample(origin + i * SAMPLE_M);
    z[i] = s.z;
    // The track's heading turns left when it grows; the screen's grows to the right.
    let h = -s.heading;
    if (i > 0) h = last + (h - last - Math.round((h - last) / (Math.PI * 2)) * Math.PI * 2);
    raw[i] = last = h;
  }
  // A junction turns the road in a few metres: eased over a few tens, like a real corner.
  const heading = smooth(raw, 6);
  if (prev?.id === id && origin >= prev.origin) {
    const before = headingAt(prev, origin);
    const turns = Math.round((before - heading[0]) / (Math.PI * 2)) * Math.PI * 2;
    for (let i = 0; i < n; i++) heading[i] += turns;
  }
  const lateral = new Float64Array(n);
  for (let i = 1; i < n; i++)
    lateral[i] = lateral[i - 1] + ((heading[i - 1] + heading[i]) / 2) * SAMPLE_M;

  const legs = route.heldLegs.filter((l) => l.start + l.length >= origin);
  const { looks, zones } = colours(legs);
  const terrainFrom = Math.floor(origin / TERRAIN_M);
  const terrain = new Uint8Array(Math.ceil(end / TERRAIN_M) - terrainFrom + 2);
  let li = 0;
  for (let i = 0; i < terrain.length; i++) {
    const d = (terrainFrom + i) * TERRAIN_M;
    while (li < legs.length - 1 && d >= legs[li].start + legs[li].length) li++;
    const leg = legs[li];
    const lines = leg && d >= leg.start ? linesAt(leg, d - leg.start) : REGIONS[route.regionAt(d)];
    terrain[i] = classify(lines, route.elevationAt(d), (k) => route.gradientAt(d + k * TERRAIN_M));
  }
  const scenery: Placed[] = [];
  const branches: Branch[] = [];
  const inside = (d: number) => d >= origin && d <= end;
  route.heldLegs.forEach((leg, k) => {
    if (leg.start + leg.length < origin) return;
    for (const item of decorOf(leg, labels.lang ?? 'en')) {
      const d = item.d + leg.start;
      if (inside(d)) scenery.push({ ...item, d });
    }
    const before = route.heldLegs[k - 1];
    if (before && inside(leg.start)) junction(before, leg, scenery, branches);
  });
  for (let km = Math.ceil(origin / 1000); km * 1000 < end; km++)
    if (km > 0)
      scenery.push({
        d: km * 1000,
        kind: 'milestone',
        size: 1,
        lateral: ROAD_HALF_M + 1.4,
        label: String(km),
      });
  if (inside(ARCH_AT_M))
    scenery.push({ d: ARCH_AT_M, kind: 'arch', size: 1, lateral: 0, label: labels.start });
  scenery.sort((a, b) => a.d - b.d);
  // Nothing grows in the mouth of a side road; the signs stay, they are what announces it.
  const clear = scenery.filter(
    (p) => p.kind === 'sign' || p.kind === 'arch' || !onSideRoad({ branches }, p.d, p.lateral, 2),
  );
  return {
    id,
    origin,
    length: end,
    loop: false,
    z,
    heading,
    lateral,
    terrain,
    terrainFrom,
    cobbles: legs.flatMap((l) =>
      l.cobbles.map(([a, b]): [number, number] => [a + l.start, b + l.start]),
    ),
    scenery: clear,
    branches,
    looks,
    zones,
    look: looks[0],
  };
}

/** Moving average over `radius` samples each side (the ends use what there is). */
function smooth(values: Float64Array, radius: number): Float64Array {
  const n = values.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(n - 1, i + radius); k++) {
      sum += values[k];
      count++;
    }
    out[i] = sum / count;
  }
  return out;
}

const blended = new Map<string, Look>();

/** The look `t` of the way from region `a` to `b`, remembered. */
function lookBetween(a: RegionId, b: RegionId, t: number): Look {
  if (a === b || t <= 0) return REGIONS[a].look;
  if (t >= 1) return REGIONS[b].look;
  const key = `${a}>${b}@${t.toFixed(3)}`;
  let look = blended.get(key);
  if (!look) blended.set(key, (look = blendLook(REGIONS[a].look, REGIONS[b].look, t)));
  return look;
}

/** The colour zones of a leg, in metres from its start. */
function legZones(leg: Leg): { from: number; look: Look }[] {
  const a = leg.from.region;
  const b = leg.to.region;
  if (a === b) return [{ from: 0, look: REGIONS[a].look }];
  const zones = [{ from: 0, look: REGIONS[a].look }];
  for (let k = 1; k <= BLEND_STEPS; k++)
    zones.push({
      from: leg.length * (BLEND_FROM + ((BLEND_TO - BLEND_FROM) * (k - 0.5)) / BLEND_STEPS),
      look: lookBetween(a, b, k / (BLEND_STEPS + 1)),
    });
  zones.push({ from: leg.length * BLEND_TO, look: REGIONS[b].look });
  return zones;
}

function colours(legs: readonly Leg[]): { looks: Look[]; zones: LookZone[] } {
  const looks: Look[] = [];
  const zones: LookZone[] = [];
  for (const leg of legs)
    for (const zone of legZones(leg)) {
      let index = looks.indexOf(zone.look);
      if (index < 0) index = looks.push(zone.look) - 1;
      if (zones[zones.length - 1]?.look !== index)
        zones.push({ from: zone.from + leg.start, look: index });
    }
  if (!looks.length) looks.push(REGIONS.polder.look);
  return { looks, zones };
}

/** The altitudes above which a country's ground is bare rock, then snow. */
type GroundLines = Pick<Region, 'rockLine' | 'snowLine'>;

/** How much of the region a leg ends in there is `d` metres along it (0: none, 1: all). */
function regionShare(leg: Leg, d: number): number {
  if (leg.from.region === leg.to.region) return 0;
  const t = Math.min(1, Math.max(0, (d / leg.length - BLEND_FROM) / (BLEND_TO - BLEND_FROM)));
  return t * t * (3 - 2 * t);
}

/**
 * A rock or snow line between two countries, `share` of the way into the second. Where only
 * one has such a line it comes down from the sky as that country nears: taken whole from the
 * middle of the road, the hills of Tuscany turned to the Riviera's bare rock in one step.
 */
export function blendLine(a: number, b: number, share: number): number {
  if (a === b) return a;
  if (Number.isFinite(a) && Number.isFinite(b)) return a + (b - a) * share;
  if (Number.isFinite(b)) return share > 0 ? b / share : Infinity;
  return share < 1 ? a / (1 - share) : Infinity;
}

function linesAt(leg: Leg, d: number): GroundLines {
  const a = REGIONS[leg.from.region];
  const b = REGIONS[leg.to.region];
  const share = regionShare(leg, d);
  return {
    rockLine: blendLine(a.rockLine, b.rockLine, share),
    snowLine: blendLine(a.snowLine, b.snowLine, share),
  };
}

function classify(lines: GroundLines, altitude: number, gradient: (k: number) => number): Terrain {
  let steep = 0;
  for (let k = -2; k <= 2; k++) steep += Math.abs(gradient(k)) / 5;
  return altitude >= lines.snowLine
    ? Terrain.Snow
    : altitude >= lines.rockLine
      ? Terrain.Rock
      : steep > 0.03
        ? Terrain.Slopes
        : Terrain.Open;
}

/** The signpost before a junction and the roads leaving it that the ride does not take. */
function junction(before: Leg, leg: Leg, scenery: Placed[], branches: Branch[]): void {
  const node = leg.from;
  const n = before.xs.length - 1;
  const arrival = Math.atan2(before.ys[n] - before.ys[n - 2], before.xs[n] - before.xs[n - 2]);
  for (const road of WORLD_INDEX.roadsAt(node.id)) {
    if (road.id === before.road.id || road.id === leg.road.id) continue;
    let angle = departureHeading(road, node.id) - arrival;
    angle -= Math.round(angle / (Math.PI * 2)) * Math.PI * 2;
    // Screen angles grow to the right.
    branches.push({ d: leg.start, angle: -angle });
  }
  scenery.push({
    d: leg.start - 45,
    kind: 'sign',
    size: 1,
    lateral: ROAD_HALF_M + 0.8,
    label: `${node.name}  ${ARROWS[leg.turn]} ${leg.to.name}`,
  });
}

/** What the sign at the foot of a climb says: how long and how steep. */
function climbSign(metres: number, gradient: number, lang: string): string {
  return `↗ ${roadLength(metres, lang)} · ${percentIn(lang, gradient * 100)}`;
}

/** The sign of a famous climb: its name and its figures as the race gives them. */
function famousSign(climb: MonumentClimb, lang: string): string {
  const f = climbFigures(climb);
  const length = roadLength(f.length, lang, 1);
  // A cobbled sector is all but flat: its sign gives its length and its stars.
  if (climb.pave) return `${climb.name}  ${length} · ${'★'.repeat(climb.pave)}`;
  const gradient = percentIn(lang, f.gradient * 100, 1);
  return `${climb.name}  ↗ ${length} · ${gradient} · max ${percentIn(lang, f.steepest * 100)}`;
}

/** `round`: metres are rounded to this many (a sign by the road says 350 m, not 347 m). */
function roadLength(metres: number, lang: string, round = 10): string {
  return metres < 1000
    ? `${Math.round(metres / round) * round} m`
    : `${decimalIn(lang, metres / 1000)} km`;
}

const decors = new Map<string, Placed[]>();
const DECORS_KEPT = 16;

/** What stands along a leg, metres from its start; made once per road, direction and language. */
function decorOf(leg: Leg, lang: string): Placed[] {
  const key = `${leg.road.id}${leg.reverse ? '<' : '>'}${lang}`;
  let decor = decors.get(key);
  if (!decor) {
    decor = decorate(leg, lang);
    decors.set(key, decor);
    if (decors.size > DECORS_KEPT) decors.delete(decors.keys().next().value!);
  }
  return decor;
}

function decorate(leg: Leg, lang: string): Placed[] {
  const { length } = leg;
  const rng = new SeededRandom(seedFrom(leg.road.id + (leg.reverse ? '<' : '>')));
  const zones = legZones(leg);
  const lookAt = (d: number) => {
    let look = zones[0].look;
    for (const z of zones) if (z.from <= d) look = z.look;
    return look;
  };
  const a = REGIONS[leg.from.region];
  const b = REGIONS[leg.to.region];
  const regionAt = (d: number) => (regionShare(leg, d) < 0.5 ? a : b);
  const zAt = (d: number) =>
    leg.zs[Math.min(leg.zs.length - 1, Math.max(0, Math.round(d / SAMPLE_M)))];
  const terrainAt = (d: number) =>
    classify(
      linesAt(leg, d),
      zAt(d),
      (k) => (zAt(d + k * TERRAIN_M + 15) - zAt(d + k * TERRAIN_M - 15)) / 30,
    );
  const out: Placed[] = [];
  const add = (item: Placed) => {
    const w = lookAt(item.d).water;
    const wet =
      w &&
      Math.sign(item.lateral) === w.side &&
      Math.abs(item.lateral) > w.from - 1.5 &&
      (w.to === null || Math.abs(item.lateral) < w.to + 1.5);
    if (wet && !IN_WATER.has(item.kind as SpriteKind)) return;
    out.push(item);
  };
  /** Keeps a thing of region `r` at `d` as often as the region is there. */
  const belongs = (r: Region, d: number) => {
    if (a === b) return true;
    const s = regionShare(leg, d);
    return rng.next() < (r === b ? s : 1 - s);
  };
  for (const region of a === b ? [a] : [a, b]) {
    for (const rule of region.scenery) {
      const [lo, hi] = rule.lateral;
      const near = Math.max(ROAD_HALF_M + 1.6, lo * 0.5);
      const span = Math.max(2, (hi - lo) * SPREAD);
      const [s0, s1] = rule.scale ?? [0.8, 1.2];
      for (const side of rule.side ? [rule.side] : [-1, 1]) {
        const gap = 1000 / (rule.perKm * DENSITY);
        for (let d = rng.next() * gap; d < length; d += gap * (0.5 + rng.next())) {
          if (!belongs(region, d)) continue;
          // Most stand near the road, a few far out; none with its foot on the road.
          const out = near + rng.next() * rng.next() * span;
          const lift = rule.lift ? rule.lift[0] + rng.next() * (rule.lift[1] - rule.lift[0]) : 0;
          const size = s0 + rng.next() * (s1 - s0);
          const clear = ROAD_HALF_M + FOOT_CLEAR_M + (FOOT_M[rule.kind] ?? 0) * size;
          const lateral = side * Math.min(FARTHEST_M, Math.max(out, clear));
          add({ d, kind: rule.kind, size, lateral, lift });
        }
      }
    }
    for (const mark of region.landmarks) {
      const every = mark.everyKm * 1000;
      for (
        let d = every * (0.2 + rng.next() * 0.8);
        d < length - 80;
        d += every * (0.6 + rng.next() * 0.8)
      ) {
        if (d < 80 || !belongs(region, d)) continue;
        const kind = mark.kind;
        let lateral: number;
        if (IN_WATER.has(kind)) {
          const w = lookAt(d).water;
          if (!w) continue;
          // On the sea or a wide lake, not far from the shore; on a canal, in the middle.
          const middle = w.to !== null && w.to - w.from <= 90 ? (w.from + w.to) / 2 : null;
          lateral = w.side * (middle ?? w.from + 16 + rng.next() * 30);
        } else if (ARCHES.has(kind)) {
          lateral = 0;
        } else {
          const [lo, hi] = mark.lateral;
          const side = lo < 0 ? -1 : rng.next() < 0.5 ? -1 : 1;
          lateral = side * (Math.abs(lo) + rng.next() * (Math.abs(hi) - Math.abs(lo)));
        }
        add({ d, kind, size: mark.scale ?? 1, lateral, lift: mark.lift });
      }
    }
  }
  // The full landscape: the same scenery far out, in clumps. On dice of its own, so that
  // what stands by the road is the same whether it is drawn or not.
  const far = new SeededRandom(seedFrom(`${leg.road.id}${leg.reverse ? '<' : '>'}rich`));
  for (const region of a === b ? [a] : [a, b])
    for (const rule of region.scenery) {
      if (rule.lift || IN_WATER.has(rule.kind)) continue;
      const [s0, s1] = rule.scale ?? [0.8, 1.2];
      const gap = 1000 / (rule.perKm * RICH_DENSITY);
      for (const side of rule.side ? [rule.side] : [-1, 1])
        for (let d = far.next() * gap; d < length; d += gap * (0.5 + far.next())) {
          const share = a === b ? 1 : region === b ? regionShare(leg, d) : 1 - regionShare(leg, d);
          const centre = RICH_FROM_M + far.next() * (RICH_TO_M - RICH_FROM_M);
          const count = far.int(RICH_CLUMP[0], RICH_CLUMP[1]);
          if (far.next() >= share) continue;
          for (let i = 0; i < count; i++) {
            const at = Math.min(length, Math.max(0, d + (far.next() - 0.5) * RICH_CLUMP_M));
            const out = Math.max(RICH_FROM_M, centre + (far.next() - 0.5) * RICH_CLUMP_M);
            const size = s0 + far.next() * (s1 - s0);
            add({ d: at, kind: rule.kind, size, lateral: side * out, rich: true });
          }
        }
    }
  // Now and then, a nod to a film.
  if (rng.next() < 0.45) {
    const d = length * (0.2 + rng.next() * 0.6);
    const region = regionAt(d);
    const egg = region.eggs.length ? region.eggs[rng.int(0, region.eggs.length - 1)] : null;
    const w = lookAt(d).water;
    if (egg && (!egg.where || w)) {
      const lateral =
        egg.where === 'sea'
          ? w!.side * (w!.from + 14)
          : egg.where === 'beach'
            ? w!.side * (w!.from - 3)
            : egg.lateral;
      add({ d, kind: egg.kind, size: 1, lateral });
    }
  }
  for (const climb of leg.climbs) {
    const famous = climb.id ? monumentClimb(climb.id) : null;
    add({
      d: climb.start,
      kind: 'sign',
      size: 1,
      lateral: ROAD_HALF_M + 0.8,
      label: famous
        ? famousSign(famous, lang)
        : climbSign(climb.end - climb.start, climb.gradient, lang),
    });
    if (famous) {
      // Race day at the top: the banner with the climb's name, and what stands there.
      add({ d: climb.end - SUMMIT_ARCH_M, kind: 'arch', size: 1, lateral: 0, label: famous.name });
      if (famous.summit)
        add({ d: climb.end - 8, kind: famous.summit, size: 1.15, lateral: -(ROAD_HALF_M + 13) });
    } else {
      add({ d: climb.end - 3, kind: 'flag', size: 1, lateral: ROAD_HALF_M + 1.2, color: FLAG_RED });
    }
    // The crowd thickens toward the top, and lines a famous climb from further down.
    const over = famous ? Math.min(climb.end - climb.start, FAMOUS_FANS_OVER_M) : FANS_OVER_M;
    for (let d = Math.max(climb.start, climb.end - over); d < climb.end - 6;) {
      const side = rng.next() < 0.5 ? -1 : 1;
      const lateral = side * (ROAD_HALF_M + 0.9 + rng.next() * 1.4);
      add({ d, kind: 'fan', size: 0.9 + rng.next() * 0.2, lateral, color: rng.pick(SHIRTS) });
      d += 4 + rng.next() * 18 * ((climb.end - d) / over);
    }
  }
  // Wild flowers by the road wherever they grow.
  for (let d = 40 + rng.next() * 60; d < length; d += 50 + rng.next() * 110) {
    if (!FLOWERY.has(regionAt(d).id) || terrainAt(d) > Terrain.Slopes) continue;
    const side = rng.next() < 0.5 ? -1 : 1;
    add({
      d,
      kind: 'flowers',
      size: 0.8 + rng.next() * 0.5,
      lateral: side * (ROAD_HALF_M + 1 + rng.next() * 1.5),
    });
  }
  for (let d = 20; d < length; d += POLE_EVERY_M)
    if (lookAt(d).poles && terrainAt(d) === Terrain.Open)
      add({ d, kind: 'pole', size: 1, lateral: -(ROAD_HALF_M + 4.5) });
  return out.sort((x, y) => x.d - y.d);
}
