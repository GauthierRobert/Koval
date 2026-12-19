/**
 * What is inked on the ground once it is painted: field furrows, the road edges, the centre
 * dashes, cobbles, and along the verges a fence and grass.
 *
 * Long lines (edges, furrows) are filled as one ribbon each from the horizon to the bottom of
 * the screen: drawn strip by strip they met in a darker dot or a gap at every joint, which
 * far away, where strips are a pixel tall, read as a dashed line. Everything with a rhythm
 * along the road (dashes, cobbles, posts, tufts) sits at fixed places on the road, not on
 * the strips, whose length changes with distance: so nothing jumps when they do. Whatever
 * stops at a distance fades out over a few tens of metres instead of vanishing.
 */
import { Course, ROAD_HALF_M, Terrain, cobbledAt } from './sketch-course';
import { Ctx, GRAPHITE, INK, hash, noise1 } from './sketch-ink';
import type { Look, Markings, Roadside } from './sketch-looks';
import { Camera, Slice, placeOnRoad } from './sketch-projection';

const FURROWS_M = [7, 11.5, 17, 25];
const FURROW_GONE_M = 600;
/** Centre dashes: one this long every period, metres. */
const DASH_M = 6;
const DASH_EVERY_M = 18;
const DASH_GONE_M = 230;
/** Half the width of the paint, metres, and its colour: the paper, barely warmed. */
const DASH_HALF_M = 0.07;
export const DASH_PAINT = '#fffdf6';
const COBBLE_GONE_M = 140;
const ROAD_GONE_M = 620;
/** Verge details (grass, fence posts) stand every this many metres. */
export const VERGE_STEP_M = 6;
export const GRASS_GONE_M = 260;
export const FENCE_GONE_M = 400;
export const FENCE_LATERAL_M = ROAD_HALF_M + 2.2;

/** 1 up to `full` metres away, 0 from `gone` on, smooth in between. */
export function fadeOut(z: number, full: number, gone: number): number {
  const t = Math.min(1, Math.max(0, (gone - z) / (gone - full)));
  return t * t * (3 - 2 * t);
}

/** True when `lateral` metres from the road (signed) is water on this route. */
function wet(look: Look, lateral: number): boolean {
  const w = look.water;
  if (!w || Math.sign(lateral) !== w.side) return false;
  return Math.abs(lateral) >= w.from - 2 && (w.to === null || Math.abs(lateral) <= w.to + 2);
}

/**
 * The road as unbroken stretches on screen, far to near. A strip hidden behind a crest
 * breaks the stretch; a strip that dips behind one ends it where the crest cuts it.
 */
export function visibleRuns(slices: readonly Slice[]): Slice[][] {
  const runs: Slice[][] = [];
  let run: Slice[] | null = null;
  for (let i = slices.length - 1; i > 0; i--) {
    const far = slices[i];
    const near = slices[i - 1];
    if (far.y >= far.clip) {
      run = null;
      continue;
    }
    if (!run) runs.push((run = [far]));
    if (near.y <= far.clip) {
      run.push(near);
      continue;
    }
    // The nearer end is behind a crest: stop where the crest line crosses the strip.
    const t = (far.clip - far.y) / (near.y - far.y);
    const lerp = (a: number, b: number) => a + (b - a) * t;
    run.push({
      ...far,
      d: lerp(far.d, near.d),
      z: lerp(far.z, near.z),
      s: lerp(far.s, near.s),
      x: lerp(far.x, near.x),
      y: far.clip,
    });
    run = null;
  }
  return runs;
}

/** Lowest screen y a point at `d` can show at: nearer ground hides what is below it. */
export function clipFor(slices: readonly Slice[], d: number): number {
  let lo = 0;
  let hi = slices.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (slices[mid].d < d) lo = mid + 1;
    else hi = mid;
  }
  return lo < slices.length ? slices[lo].clip : Number.NEGATIVE_INFINITY;
}

/**
 * Adds one ribbon to the current path: a line through (xs, ys) whose width at each point
 * is ws, as a single closed shape. Filled, it has no joints to show.
 */
function ribbon(ctx: Ctx, xs: number[], ys: number[], ws: number[]): void {
  const n = xs.length;
  if (n < 2) return;
  const ox: number[] = [];
  const oy: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const k = ws[i] / 2 / (Math.hypot(dx, dy) || 1);
    ox.push(-dy * k);
    oy.push(dx * k);
  }
  ctx.moveTo(xs[0] + ox[0], ys[0] + oy[0]);
  for (let i = 1; i < n; i++) ctx.lineTo(xs[i] + ox[i], ys[i] + oy[i]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(xs[i] - ox[i], ys[i] - oy[i]);
  ctx.closePath();
}

/**
 * Adds a ribbon along the road at `lateral(d)` metres from its centre, for the points of
 * `run` where `keep` holds, `width(sl)` px wide.
 */
function rail(
  ctx: Ctx,
  run: readonly Slice[],
  lateral: (d: number, z: number) => number,
  width: (sl: Slice) => number,
  keep: (sl: Slice) => boolean = () => true,
): void {
  let xs: number[] = [];
  let ys: number[] = [];
  let ws: number[] = [];
  const flush = () => {
    ribbon(ctx, xs, ys, ws);
    xs = [];
    ys = [];
    ws = [];
  };
  for (const sl of run) {
    if (!keep(sl)) {
      flush();
      continue;
    }
    xs.push(sl.x + lateral(sl.d, sl.z) * sl.s);
    ys.push(sl.y);
    ws.push(width(sl));
  }
  flush();
}

/** Field furrows beside the road, running to the horizon: the strongest depth cue. */
export function drawFurrows(ctx: Ctx, runs: readonly Slice[][], look: Look): void {
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = GRAPHITE;
  ctx.beginPath();
  const width = (sl: Slice) =>
    Math.max(sl.s * 0.025, 0.55 * fadeOut(sl.z, FURROW_GONE_M * 0.55, FURROW_GONE_M));
  const keep = (sl: Slice) => sl.terrain === Terrain.Open && sl.z < FURROW_GONE_M + 30;
  for (const lat of FURROWS_M)
    for (const side of [-1, 1]) {
      if (wet(look, side * lat)) continue;
      const at = (d: number) => side * (lat + noise1(d * 0.03 + lat, 7) * 0.4);
      for (const run of runs) rail(ctx, run, at, width, keep);
    }
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Road edges in ink, a second lighter pass of the pen beside them near the riders. Where
 * `soft(d)` holds (a track of earth or snow) the edge is a faint broken line: no kerb there.
 */
export function drawEdges(
  ctx: Ctx,
  runs: readonly Slice[][],
  boilFrame: number,
  soft: (d: number) => boolean = () => false,
): void {
  const boil = boilFrame * 11;
  const keep = (sl: Slice) => sl.z < ROAD_GONE_M + 40;
  const wobble = (side: number, extra: number) => (d: number) =>
    side * (ROAD_HALF_M + noise1(d * 0.07 + side * 37, boil) * 0.09 + extra);
  // Thin far away, down to a thread where the road melts into the fields.
  const width = (sl: Slice) =>
    Math.min(3.4, Math.max(sl.s * 0.055, 0.6 * fadeOut(sl.z, ROAD_GONE_M * 0.5, ROAD_GONE_M)));
  const hard = (sl: Slice) => keep(sl) && !soft(sl.d);
  ctx.fillStyle = INK;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  for (const run of runs) for (const side of [-1, 1]) rail(ctx, run, wobble(side, 0), width, hard);
  ctx.fill();
  const second = (sl: Slice) => width(sl) * 0.55 * fadeOut(sl.z, 60, 100);
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (const run of runs)
    for (const side of [-1, 1])
      rail(ctx, run, wobble(side, 0.07), second, (sl) => sl.z < 110 && !soft(sl.d));
  ctx.fill();
  // A track's edge: the grass or the sand frays into it, a thin line that comes and goes.
  const frayed = (sl: Slice) => keep(sl) && soft(sl.d) && noise1(sl.d * 0.11, 5) > -0.15;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  for (const run of runs)
    for (const side of [-1, 1]) rail(ctx, run, wobble(side, 0.05), (sl) => width(sl) * 0.6, frayed);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The paint of the road at a distance: the region's markings in the light of the hour. */
export type PaintAt = (d: number) => { centre: Markings['centre']; paint: string; edges: boolean };

const LINE_GONE_M = 200;
/** A solid line's half width and where it runs, metres from the middle. */
const LINE_HALF_M = 0.06;
const DOUBLE_AT_M = 0.13;
const EDGE_LINE_AT_M = ROAD_HALF_M - 0.32;

/**
 * Solid lines painted along the road: a double centre line and lines along both edges, each
 * a ribbon in one piece from the horizon down (one fill per colour of paint on screen).
 */
export function drawSolidLines(ctx: Ctx, runs: readonly Slice[][], paintAt: PaintAt): void {
  const colours = new Set<string>();
  for (const run of runs)
    for (const sl of run) {
      const p = paintAt(sl.d);
      if (p.centre === 'double' || p.edges) colours.add(p.paint);
    }
  if (!colours.size) return;
  const width = (sl: Slice) =>
    Math.max(sl.s * LINE_HALF_M * 2, 0.7 * fadeOut(sl.z, LINE_GONE_M * 0.6, LINE_GONE_M));
  const near = (sl: Slice) => sl.z < LINE_GONE_M && !sl.cobbled;
  for (const colour of colours) {
    const double = (sl: Slice) => {
      const p = paintAt(sl.d);
      return near(sl) && p.centre === 'double' && p.paint === colour;
    };
    const edges = (sl: Slice) => {
      const p = paintAt(sl.d);
      return near(sl) && p.edges && p.paint === colour;
    };
    ctx.fillStyle = colour;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    for (const run of runs) {
      for (const side of [-1, 1]) {
        rail(ctx, run, () => side * DOUBLE_AT_M, width, double);
        rail(ctx, run, () => side * EDGE_LINE_AT_M, width, edges);
      }
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Concrete slabs: a joint across the road every this many metres, and one down its middle. */
const SLAB_M = 5;
const SLAB_GONE_M = 130;

/**
 * The joints of a concrete road where `slabs(d)` holds: thin pencil lines across it at fixed
 * places on the road, fading with distance, and the long joint down the middle.
 */
export function drawSlabs(
  ctx: Ctx,
  cam: Camera,
  slices: readonly Slice[],
  runs: readonly Slice[][],
  slabs: (d: number) => boolean,
): void {
  const camD = cam.riderD - cam.pose.back;
  // All the joints in one stroke: a hair line far away, a pencil line near the riders.
  ctx.strokeStyle = GRAPHITE;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let d = Math.floor((camD + SLAB_GONE_M) / SLAB_M) * SLAB_M; d > camD + 1; d -= SLAB_M) {
    if (!slabs(d) || cobbledAt(cam.course, d)) continue;
    const p = placeOnRoad(cam, d);
    if (p.y >= clipFor(slices, d)) continue;
    const half = (ROAD_HALF_M - 0.05) * p.s;
    ctx.moveTo(p.x - half, p.y);
    ctx.lineTo(p.x + half, p.y);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = GRAPHITE;
  ctx.beginPath();
  const width = (sl: Slice) => Math.max(0.5, sl.s * 0.02);
  const keep = (sl: Slice) => sl.z < SLAB_GONE_M && !sl.cobbled && slabs(sl.d);
  for (const run of runs) rail(ctx, run, () => 0, width, keep);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Centre dashes, painted on the road every few metres: never on cobbles. Each is a strip of
 * pale paint as wide as a real one, outlined with the pencil: far away the two outlines
 * merge into the pen stroke of a dashed line, near the riders it stays a road marking (one
 * bold stroke of ink there read as a crack running under the wheels). `paint`: the paint's
 * colour in the light of the hour, by distance (a region without dashes has none).
 */
export function drawCentreLine(
  ctx: Ctx,
  cam: Camera,
  slices: readonly Slice[],
  boilFrame: number,
  paintAt?: PaintAt,
): void {
  const camD = cam.riderD - cam.pose.back;
  const boil = boilFrame * 11 + 3;
  ctx.strokeStyle = INK;
  ctx.fillStyle = DASH_PAINT;
  ctx.lineJoin = 'round';
  const first = Math.floor((camD + DASH_GONE_M) / DASH_EVERY_M) * DASH_EVERY_M;
  for (let d0 = first; d0 + DASH_M > camD + 1; d0 -= DASH_EVERY_M) {
    const d1 = Math.max(d0, camD + 1);
    const d2 = d0 + DASH_M;
    if (cobbledAt(cam.course, d1) || cobbledAt(cam.course, d2)) continue;
    const marks = paintAt?.(d0);
    if (marks && marks.centre !== 'dashes') continue;
    if (marks) ctx.fillStyle = marks.paint;
    const a = placeOnRoad(cam, d2);
    const b = placeOnRoad(cam, d1);
    const clip = clipFor(slices, d2);
    if (a.y >= clip) continue;
    const alpha = fadeOut(a.z, DASH_GONE_M - 60, DASH_GONE_M);
    if (alpha <= 0) continue;
    const wob = (p: { x: number; s: number }, d: number) =>
      p.x + noise1(d * 0.1, boil) * 0.05 * p.s;
    const xa = wob(a, d2);
    const xb = wob(b, d1);
    const wa = Math.max(0.25, a.s * DASH_HALF_M);
    const wb = Math.max(0.25, b.s * DASH_HALF_M);
    ctx.beginPath();
    ctx.moveTo(xa - wa, a.y);
    ctx.lineTo(xa + wa, a.y);
    ctx.lineTo(xb + wb, b.y);
    ctx.lineTo(xb - wb, b.y);
    ctx.closePath();
    ctx.globalAlpha = alpha * 0.9;
    ctx.fill();
    // The pencil line thins as the paint widens: it only has to carry the dash far away.
    ctx.globalAlpha = alpha * Math.max(0.45, 1 - wb / 14);
    ctx.lineWidth = Math.max(0.5, Math.min(1.5, ((a.s + b.s) / 2) * 0.03));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * Cobblestones: staggered rows of little arcs across the road, one row per metre. Far rows
 * thin out by fading, every third row last, so the pattern never jumps.
 */
export function drawCobbles(ctx: Ctx, cam: Camera, slices: readonly Slice[]): void {
  const course: Course = cam.course;
  if (!course.cobbles.length) return;
  const camD = cam.riderD - cam.pose.back;
  ctx.strokeStyle = GRAPHITE;
  const stone = 0.62;
  for (let d = Math.floor(camD + COBBLE_GONE_M); d > camD + 1; d--) {
    if (!cobbledAt(course, d)) continue;
    const p = placeOnRoad(cam, d);
    if (p.y >= clipFor(slices, d)) continue;
    const major = d % 3 === 0;
    const alpha =
      Math.min(0.8, 30 / p.z + 0.25) *
      (major ? fadeOut(p.z, COBBLE_GONE_M - 40, COBBLE_GONE_M) : fadeOut(p.z, 30, 60));
    if (alpha <= 0.01) continue;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(0.5, p.s * 0.018);
    ctx.beginPath();
    const shift = (d % 2) * stone * 0.5;
    const w = stone * 0.42 * p.s;
    for (let lat = -ROAD_HALF_M + shift + 0.1; lat < ROAD_HALF_M - 0.3; lat += stone) {
      const cx = p.x + (lat + stone / 2) * p.s;
      ctx.moveTo(cx - w, p.y);
      ctx.quadraticCurveTo(cx, p.y - w * 0.5, cx + w, p.y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** A point of the road on screen, and its distance. */
export interface RoadPoint {
  x: number;
  y: number;
  z: number;
  s: number;
}

/**
 * Grass ticks on one verge at road distance `d`: one side then the other along the road.
 * `other`: the tuft of the opposite verge there (the full landscape has both).
 */
export function drawGrass(
  ctx: Ctx,
  p: RoadPoint,
  d: number,
  look: Look,
  other = false,
  /** The wind's bend of the blades, a share of their height (see `bladeLean`), by verge. */
  wind?: (side: number, k: number) => number,
): void {
  const tufts = look.tufts ?? 'grass';
  if (tufts === 'none') return;
  const alpha = 0.7 * fadeOut(p.z, GRASS_GONE_M - 70, GRASS_GONE_M);
  if (alpha <= 0.01) return;
  const k = Math.round(d / VERGE_STEP_M);
  const side = (k % 2 === 0 ? -1 : 1) * (other ? -1 : 1);
  const r = hash(k * 2 + side + (other ? 977 : 0));
  const lat = ROAD_HALF_M + 0.6 + r * 1.8;
  if (wet(look, side * lat)) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = GRAPHITE;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, p.s * 0.025);
  const gx = p.x + side * lat * p.s;
  ctx.beginPath();
  if (tufts === 'stones') {
    // Two pebbles, a big one and a small one beside it.
    const w = (0.14 + r * 0.12) * p.s;
    ctx.moveTo(gx - w, p.y);
    ctx.quadraticCurveTo(gx - w * 0.2, p.y - w * 1.3, gx + w, p.y);
    const x2 = gx + side * w * 1.7;
    ctx.moveTo(x2 - w * 0.45, p.y);
    ctx.quadraticCurveTo(x2, p.y - w * 0.7, x2 + w * 0.45, p.y);
    ctx.stroke();
    return;
  }
  // Tall grass stands twice as high and leans more.
  const h = tufts === 'tall' ? 2.2 : 1;
  // The wind bends every tip of the tuft the same way, by a share of its height.
  const bend = wind ? wind(side, k) * p.s : 0;
  const tall = 0.2 + r * 0.15;
  ctx.moveTo(gx, p.y);
  ctx.lineTo(gx + side * (0.03 + r * 0.08) * h * p.s + bend * tall * h, p.y - tall * h * p.s);
  ctx.moveTo(gx + 0.12 * p.s, p.y);
  ctx.lineTo(gx + 0.16 * h * p.s + bend * 0.18 * h, p.y - 0.18 * h * p.s);
  ctx.moveTo(gx - 0.1 * p.s, p.y);
  ctx.lineTo(gx - 0.16 * h * p.s + bend * 0.15 * h, p.y - (0.12 + r * 0.1) * h * p.s);
  if (h > 1) {
    ctx.moveTo(gx + 0.02 * p.s, p.y);
    ctx.quadraticCurveTo(
      gx - 0.05 * p.s + bend * 0.2,
      p.y - 0.4 * p.s,
      gx - 0.2 * p.s + bend * 0.62,
      p.y - 0.62 * p.s,
    );
  }
  ctx.stroke();
}

/** True where a wall runs: most of the way, with a gap now and then. */
export function wallAt(d: number): boolean {
  return noise1(d * 0.004, 23) >= -0.45;
}

/** True where the fence runs: on and off along the open roads. */
export function fenceAt(d: number): boolean {
  return noise1(d * 0.004, 21) >= 0.05;
}

/**
 * A post of the wooden fence on the right verge at road distance `d`, and its two rails back
 * to the previous (farther) post when there is one.
 */
export function drawFencePost(ctx: Ctx, p: RoadPoint, d: number, prev: RoadPoint | null): void {
  const alpha = 0.9 * fadeOut(p.z, FENCE_GONE_M - 80, FENCE_GONE_M);
  if (alpha <= 0.01) return;
  const x = p.x + FENCE_LATERAL_M * p.s;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, p.s * 0.04);
  ctx.beginPath();
  ctx.moveTo(x, p.y);
  ctx.lineTo(x + noise1(d, 4) * 0.03 * p.s, p.y - 1.1 * p.s);
  if (prev) {
    const px = prev.x + FENCE_LATERAL_M * prev.s;
    for (const h of [0.55, 0.95]) {
      ctx.moveTo(px, prev.y - h * prev.s);
      ctx.lineTo(x, p.y - h * p.s + noise1(d * 0.5 + h, 6) * 0.04 * p.s);
    }
  }
  ctx.stroke();
}

/** How far right of the middle of the road each kind of roadside stands, metres. */
export const ROADSIDE_LATERAL_M: Record<Roadside, number> = {
  fence: FENCE_LATERAL_M,
  wall: ROAD_HALF_M + 1.4,
  barrier: ROAD_HALF_M + 0.9,
  snowpoles: ROAD_HALF_M + 0.8,
};
/** Walls, barriers and snow poles are drawn this far, metres: farther they are a few pixels. */
export const ROADSIDE_GONE_M = 260;
/** Past this far, a wall or a barrier is drawn from every other post, metres. */
export const ROADSIDE_COARSE_M = 120;
/** A pair of snow poles stands every this many verge steps. */
export const SNOWPOLE_STEPS = 4;
/** The colours of what lines the road, in the light of the hour. */
export interface RoadsideColours {
  stone: string;
  steel: string;
  tip: string;
}
/** Their colours by day. */
export const ROADSIDE_COLOURS: RoadsideColours = {
  stone: '#ada38f',
  steel: '#d4d8db',
  tip: '#d9574a',
};

/**
 * A stretch of what lines the road (see `Roadside`) at road distance `d`, joined back to the
 * previous (farther) one when there is one. The fence has its own `drawFencePost`.
 */
export function drawRoadside(
  ctx: Ctx,
  kind: Exclude<Roadside, 'fence'>,
  p: RoadPoint,
  d: number,
  prev: RoadPoint | null,
  look: Look,
  colours: RoadsideColours,
): void {
  const alpha = 0.9 * fadeOut(p.z, ROADSIDE_GONE_M - 70, ROADSIDE_GONE_M);
  if (alpha <= 0.01) return;
  const lat = ROADSIDE_LATERAL_M[kind];
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'snowpoles') {
    // A pole each side, a red tip on each: they say where the road is under the snow.
    ctx.lineWidth = Math.max(0.5, p.s * 0.045);
    ctx.beginPath();
    const tips: number[] = [];
    for (const side of [-1, 1]) {
      if (wet(look, side * lat)) continue;
      const x = p.x + side * lat * p.s;
      ctx.moveTo(x, p.y);
      ctx.lineTo(x, p.y - 1.8 * p.s);
      tips.push(x);
    }
    ctx.stroke();
    ctx.strokeStyle = colours.tip;
    ctx.lineWidth = Math.max(0.8, p.s * 0.07);
    ctx.beginPath();
    for (const x of tips) {
      ctx.moveTo(x, p.y - 1.25 * p.s);
      ctx.lineTo(x, p.y - 1.75 * p.s);
    }
    ctx.stroke();
    return;
  }
  const x = p.x + lat * p.s;
  const px = prev && prev.x + lat * prev.s;
  const [low, high] = kind === 'wall' ? [0, 0.62] : [0.42, 0.68];
  if (prev && px !== null) {
    // The face: the wall's stones, or the barrier's steel band.
    ctx.fillStyle = kind === 'wall' ? colours.stone : colours.steel;
    ctx.beginPath();
    ctx.moveTo(px, prev.y - low * prev.s);
    ctx.lineTo(px, prev.y - high * prev.s);
    ctx.lineTo(x, p.y - high * p.s);
    ctx.lineTo(x, p.y - low * p.s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineWidth = Math.max(0.5, p.s * 0.035);
  ctx.beginPath();
  if (kind === 'barrier') {
    // A short post under the band, and the band's two edges.
    ctx.moveTo(x, p.y);
    ctx.lineTo(x, p.y - high * p.s);
  }
  if (prev && px !== null) {
    const at = (t: number, h: number) => {
      const s_ = prev.s + (p.s - prev.s) * t;
      return [px + (x - px) * t, prev.y + (p.y - prev.y) * t - h * s_, s_] as const;
    };
    if (kind === 'barrier') {
      ctx.moveTo(px, prev.y - high * prev.s);
      ctx.lineTo(x, p.y - high * p.s);
      ctx.moveTo(px, prev.y - low * prev.s);
      ctx.lineTo(x, p.y - low * p.s);
    } else {
      // The capping stones: a lumpy top line, three humps to a stretch.
      const r = hash(Math.round(d) * 3 + 1);
      ctx.moveTo(px, prev.y - high * prev.s);
      for (let k = 1; k <= 3; k++) {
        const [cx, cy] = at(k / 3 - 1 / 6, high + 0.07 + hash(Math.round(d) + k) * 0.05);
        const [ex, ey] = at(k / 3, high);
        ctx.quadraticCurveTo(cx, cy, ex, ey);
      }
      // Two courses of stones in the face, laid staggered, never twice the same.
      for (const [course, from] of [
        [0.2, 0.08 + r * 0.1],
        [0.42, 0.22 + r * 0.1],
      ] as const)
        for (let t = from; t < 0.95; t += 0.32) {
          const [sx, sy, ss] = at(t, course);
          ctx.moveTo(sx - 0.22 * ss, sy);
          ctx.quadraticCurveTo(sx, sy - 0.12 * ss, sx + 0.24 * ss, sy + 0.01 * ss);
        }
    }
  }
  ctx.stroke();
}
