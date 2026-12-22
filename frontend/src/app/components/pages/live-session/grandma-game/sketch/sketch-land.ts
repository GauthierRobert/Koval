/**
 * The lie of the land beside the road: how high the ground stands at a point of the country,
 * above the road's own level there. The road and its verges are the datum; from the verge
 * out the land rolls (each region its own way: none over the polder, hills in the Ardennes,
 * dunes in the desert) and, in the mountains, climbs one side of the road as the hillside
 * the road is cut into. It only ever rises: what is higher than the road hides what lies
 * behind it, so the strips of raised land can be painted over the flat ground, far to near.
 *
 * A plain function of the place, so the land does not move as the camera does, and smooth
 * along the road: the shape of a country comes in over a few hundred metres. Pure: no canvas.
 */
import {
  BRANCH_M,
  Course,
  CourseFeature,
  ROAD_HALF_M,
  Terrain,
  lookAt,
  terrainAt,
} from './sketch-course';

/** The road's grass verge, metres wide. */
export const VERGE_M = 2.4;
/** The land is level with the road this far from its middle, and rises from there. */
export const LAND_FROM_M = ROAD_HALF_M + VERGE_M + 0.6;
/** The rolling country has its full height this far out. */
const ROLL_FULL_M = 70;
/**
 * Along the verge the land often steps up at once, a low bank the road was dug through: this
 * tall for each metre the country rolls, never taller than `LIP_MOST_M`, over `LIP_M` metres.
 */
const LIP_PER_ROLL = 0.11;
const LIP_MOST_M = 1.3;
const LIP_M = 3.5;
/**
 * The mountainside a road is cut into: a wall that stands `bank` metres tall `BANK_M` from
 * the verge (steeper than one in one on bare rock), and goes on climbing behind it.
 */
const BANK_M = 26;
/** How fast it goes on climbing, metres per metre, per metre of bank. */
const BANK_SLOPE = 0.009;
/** Its side of the road changes about every this many metres, and it comes and goes. */
const BANK_SIDE_M = 640;
const BANK_THERE_M = 290;
/** Country that rolls less than this has no mountainside; 4 m more and it has them whole. */
const MOUNTAINOUS_FROM_M = 6;
/** Far out the country stands higher: the road keeps to the low ground. */
const FAR_RISE_M = 320;
/** The shape of the land is set every this many metres of road, and eased between. */
const SHAPE_M = 96;
/** Level ground this far around a junction: a side road leaves on the flat. */
const JUNCTION_FLAT_M = BRANCH_M + 20;
const JUNCTION_EASE_M = 130;

/** How the hills roll on each kind of ground, and how tall its bank is, metres. */
const BY_TERRAIN: Record<Terrain, { roll: number; bank: number }> = {
  [Terrain.Open]: { roll: 1, bank: 16 },
  [Terrain.Slopes]: { roll: 1.6, bank: 12 },
  [Terrain.Rock]: { roll: 1.9, bank: 30 },
  [Terrain.Snow]: { roll: 1.7, bank: 22 },
};

function smooth(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/** The land's shape at a point of the road, on one side: its roll and its bank, metres. */
export interface LandShape {
  roll: number;
  bank: number;
}

const FLAT: LandShape = { roll: 0, bank: 0 };

function wetAt(course: Course, d: number, side: number): boolean {
  return lookAt(course, d).water?.side === side;
}

/** The shapes already worked out for a road: asked again for every drawing, on every frame. */
const KNOWN = new WeakMap<Course, Map<number, LandShape>>();

/** The shape set at the mark `g` (a multiple of `SHAPE_M`). */
function shapeAtMark(course: Course, g: number, side: number): LandShape {
  let known = KNOWN.get(course);
  if (!known) KNOWN.set(course, (known = new Map()));
  const key = (g / SHAPE_M) * 2 + (side < 0 ? 0 : 1);
  let shape = known.get(key);
  if (!shape) known.set(key, (shape = markShape(course, g, side)));
  return shape;
}

function markShape(course: Course, g: number, side: number): LandShape {
  // Water lies flat, and so does its shore: level from one mark before it to one after.
  if (
    wetAt(course, g, side) ||
    wetAt(course, g - SHAPE_M, side) ||
    wetAt(course, g + SHAPE_M, side)
  )
    return FLAT;
  const by = BY_TERRAIN[terrainAt(course, g)];
  const rolling = lookAt(course, g).rolling ?? 0;
  // The mountainside is on one side of the road for a while, then on the other; here it
  // towers over the road, there it stands back and the view opens. In open country it is
  // only there now and then, and only where the hills are tall.
  const mountainSide = smooth(0.5 + side * 1.6 * Math.sin(g / BANK_SIDE_M + 1.3));
  const wave = Math.sin(g / BANK_THERE_M + 0.4);
  const there =
    terrainAt(course, g) === Terrain.Open
      ? smooth(1.8 * wave - 0.5)
      : 0.25 + 0.75 * smooth(0.5 + 1.3 * wave);
  const mountainous = Math.min(1, Math.max(0, (rolling - MOUNTAINOUS_FROM_M) / 4));
  const bank = by.bank * mountainSide * there * mountainous;
  return { roll: rolling * by.roll, bank };
}

/** How level a junction keeps the land at `d` on `side`: 0 at the side road, 1 away from it. */
function junctionEase(course: Course, d: number, side: number): number {
  let ease = 1;
  for (const b of course.branches) {
    if (Math.sign(b.angle) !== side) continue;
    const away = Math.abs(d - b.d - BRANCH_M / 2);
    if (away < JUNCTION_FLAT_M + JUNCTION_EASE_M)
      ease = Math.min(ease, smooth((away - JUNCTION_FLAT_M) / JUNCTION_EASE_M));
  }
  return ease;
}

/** Level ground along a village street and on both banks under a bridge, eased over this. */
const BUILT_EASE_M = 60;
const LEVEL: ReadonlySet<CourseFeature['kind']> = new Set(['town', 'bridge', 'flyover']);

/** How level a village or a bridge keeps the land at `d`: 0 there, 1 away from them. */
function builtEase(course: Course, d: number): number {
  let ease = 1;
  for (const f of course.features ?? []) {
    if (f.from - BUILT_EASE_M > d) break;
    if (!LEVEL.has(f.kind) || d > f.to + BUILT_EASE_M) continue;
    const away = Math.max(f.from - d, d - f.to, 0);
    ease = Math.min(ease, smooth(away / BUILT_EASE_M));
  }
  return ease;
}

/** The shape of the land at road distance `d` on `side` (-1 left, 1 right). */
export function landShapeAt(course: Course, d: number, side: number): LandShape {
  if (!course.looks.length) return FLAT;
  const g = Math.floor(d / SHAPE_M) * SHAPE_M;
  const a = shapeAtMark(course, g, side);
  const b = shapeAtMark(course, g + SHAPE_M, side);
  if (a === FLAT && b === FLAT) return FLAT;
  const t = smooth((d - g) / SHAPE_M);
  const ease = junctionEase(course, d, side) * builtEase(course, d);
  if (ease <= 0) return FLAT;
  return {
    roll: (a.roll + (b.roll - a.roll) * t) * ease,
    bank: (a.bank + (b.bank - a.bank) * t) * ease,
  };
}

/** Height of land of `shape` at road distance `d`, `out` metres from the road's middle. */
export function landHeight(shape: LandShape, d: number, side: number, out: number): number {
  if (out <= LAND_FROM_M || (shape.roll <= 0 && shape.bank <= 0)) return 0;
  const from = out - LAND_FROM_M;
  let h = 0;
  if (shape.roll > 0) {
    // Two swells that cross: long ones along the road, shorter ones across the fields.
    const p = side * 1.9;
    const swell =
      0.5 +
      0.3 * Math.sin(d * 0.0171 + out * 0.031 + p) +
      0.2 * Math.sin(d * 0.0079 - out * 0.047 + p * 2.3);
    const rise = smooth(from / (ROLL_FULL_M - LAND_FROM_M));
    h += shape.roll * rise * swell * (1 + Math.min(out, 600) / FAR_RISE_M);
    // The bank comes and goes along the road, each side in its own time.
    const there = Math.max(0, Math.sin(d * 0.0113 + side * 2.4));
    h += Math.min(LIP_MOST_M, shape.roll * LIP_PER_ROLL) * there * there * smooth(from / LIP_M);
  }
  if (shape.bank > 0) {
    // Its top is not a ruled line: the bank is taller here, lower there.
    const uneven = 0.8 + 0.2 * Math.sin(d * 0.023 + side);
    h += shape.bank * uneven * (smooth(from / BANK_M) + BANK_SLOPE * Math.min(from, 500));
  }
  return h;
}

/** Height of the land at road distance `d`, `lateral` metres to the right of the road. */
export function landAt(course: Course, d: number, lateral: number): number {
  const out = Math.abs(lateral);
  if (out <= LAND_FROM_M) return 0;
  const side = lateral < 0 ? -1 : 1;
  return landHeight(landShapeAt(course, d, side), d, side, out);
}
