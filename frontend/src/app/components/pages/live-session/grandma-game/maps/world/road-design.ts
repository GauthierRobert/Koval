/**
 * Designs a road of the world from the two places it joins and the regions it crosses: its
 * bends, the hairpins a climb needs to stay rideable, its hills and its cobbles, and what it
 * goes through, under or over (tunnels, bridges, villages, avenues: `RoadFeature`). Seeded
 * by the road's id: a road is the same on every ride and on every device. Cheap (a few
 * hundred points): only `roadTrack`, which densifies a road into a 5 m track, costs
 * anything, and it runs for the roads a ride takes, never for the whole world.
 *
 * A road is laid out from pieces (`RoadMove`): straights, long sweeps, corners and esses,
 * in each region's own mix, so that no two roads bend alike. Its hills are one after the
 * other, each of its own kind (a long drag, a short wall, a run of rollers, a dip down to a
 * river) and as steep as the region allows. A big hill may be tunnelled through instead, a
 * valley may have a river and a bridge at its bottom: what is built follows the land.
 */
import { ElevationKey, PlanPoint, RouteTrack, SURVEYED } from '../../engine/route-track';
import { SeededRandom, seedFrom } from '../../engine/seeded-random';
import { climbFigures, MonumentClimb, monumentClimb, MonumentClimbId } from './monument-climbs';
import { REGIONS } from './world-regions';
import {
  Built,
  FeatureKind,
  RoadFeature,
  RoadMove,
  RoadStyle,
  TownStyle,
  WorldNode,
  WorldRoad,
} from './world-types';
import { WORLD, WORLD_INDEX, WorldIndex } from './world-map';

export interface RoadDesign {
  plan: PlanPoint[];
  elevation: ElevationKey[];
  /** Cobbled stretch, as shares of the road (from `from` to `to`). */
  cobbles: [number, number][];
  /** The design's approximate length, metres. */
  length: number;
  /** The famous climb the road ends with, as shares of the road: the top is at its end. */
  climb?: { id: MonumentClimbId; from: number; to: number };
  /** Tunnels, bridges, villages, avenues..., sorted along the road. */
  features: RoadFeature[];
}

/** Straight-ish ends: a road leaves a junction before it starts bending. */
const CALM_ENDS_M = 260;
/** A climb is laid out for this share of the steepest gradient: hills come on top. */
const CLIMB_SHARE = 0.72;
const HAIRPIN_LEG_M = 1000;
/** A famous climb is reached by at least this much ordinary road. */
const APPROACH_M = 300;
/** How far a climb gets, as the crow flies, per metre of road: straight up, or in hairpins. */
const STRAIGHT_CLIMB = 0.97;
const HAIRPIN_CLIMB = 0.7;
/** The plan of a winding road is set every this many metres (a corner needs them close). */
const PLAN_STEP_M = 30;
/** Before the road comes back to its line for the end, it keeps this much road in hand. */
const HOMEWARD_M = 420;
/** The elevation is set every this many metres: a short wall keeps its shape. */
const PROFILE_STEP_M = 25;
/** No hill starts nearer an end than this: a road leaves a junction on the level. */
const LEVEL_ENDS_M = 160;
/** A tunnel's mouth is this far from the foot of the hill it goes through, at most. */
const TUNNEL_HALF_M = 280;
/** What it takes to be worth a tunnel: a hill this tall. */
const TUNNEL_HILL_M = 9;
/** What it takes to have a river at the bottom: a dip this deep. */
const RIVER_DIP_M = 2.5;
/** A road over another road climbs this high to cross it. */
const FLYOVER_RISE_M = 6;
/** Features keep this far apart, metres. */
const FEATURE_GAP_M = 40;
const EVEN_MIX: Record<RoadMove, number> = { straight: 1, sweep: 1.4, corner: 0.8, esses: 0.6 };

export function styleOf(a: WorldNode, b: WorldNode): RoadStyle {
  const s = REGIONS[a.region].road;
  const t = REGIONS[b.region].road;
  const avg = (x: number, y: number) => (x + y) / 2;
  const moves: Partial<Record<RoadMove, number>> = {};
  for (const m of Object.keys(EVEN_MIX) as RoadMove[])
    moves[m] = avg(s.moves?.[m] ?? EVEN_MIX[m], t.moves?.[m] ?? EVEN_MIX[m]);
  return {
    bends: avg(s.bends, t.bends),
    wavelength: avg(s.wavelength, t.wavelength),
    relief: avg(s.relief, t.relief),
    reliefWavelength: avg(s.reliefWavelength, t.reliefWavelength),
    maxGrade: avg(s.maxGrade, t.maxGrade),
    cobbles: Math.min(s.cobbles ?? 0, t.cobbles ?? 0),
    moves,
  };
}

export function designRoad(road: WorldRoad, index: WorldIndex = WORLD_INDEX): RoadDesign {
  const a = index.node(road.from)!;
  const b = index.node(road.to)!;
  const style = styleOf(a, b);
  const rng = new SeededRandom(seedFrom(road.id));
  if (road.climb) return designClimbRoad(road, road.climb, a, b, style, rng, index);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const D = Math.hypot(dx, dy);
  const ux = dx / D;
  const uy = dy / D;
  const rise = Math.abs(b.z - a.z);
  const needed = rise / (style.maxGrade * CLIMB_SHARE);
  const zigzag = road.hairpins || needed > D * 1.12;
  const plan = zigzag
    ? switchbacks(a, ux, uy, D, Math.max(needed, D * 1.3) * 1.06, rng)
    : winding(a, ux, uy, D, style, road.bends ?? 1, rng);
  const length = polyline(plan);
  const built = new Builder(road, a, b, length, index);
  const hills = profile(a.z, b.z, length, style, road.relief ?? style.relief, rng, built);
  const cobbles: [number, number][] = [];
  if (style.cobbles && rng.next() < style.cobbles) {
    const from = 0.2 + rng.next() * 0.5;
    cobbles.push([from, Math.min(0.92, from + 400 / length + rng.next() * 0.06)]);
  }
  built.finish(hills.flats, zigzag);
  return { plan, elevation: hills.keys, cobbles, length, features: built.features };
}

/**
 * A road that ends with a famous climb: ordinary road from `a` to the foot, then the climb
 * as it is on the map (straight at the hill or in its hairpins) and as it is surveyed, its
 * gradients and cobbles to the metre, up to the top at `b`.
 */
function designClimbRoad(
  road: WorldRoad,
  id: MonumentClimbId,
  a: WorldNode,
  b: WorldNode,
  style: RoadStyle,
  rng: SeededRandom,
  index: WorldIndex,
): RoadDesign {
  const climb: MonumentClimb = monumentClimb(id);
  const figures = climbFigures(climb);
  const D = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / D;
  const uy = (b.y - a.y) / D;
  const reach = Math.min(
    figures.length * (climb.hairpins ? HAIRPIN_CLIMB : STRAIGHT_CLIMB),
    D - APPROACH_M,
  );
  const foot = { x: a.x + ux * (D - reach), y: a.y + uy * (D - reach) };
  const approach = winding(a, ux, uy, D - reach, style, road.bends ?? 1, rng);
  const ascent = climb.hairpins
    ? switchbacks(foot, ux, uy, reach, figures.length, rng, climb.hairpins + 1)
    : sweeping(foot, ux, uy, reach, style.bends * 0.3, style.wavelength, rng);
  const plan = [...approach, ...ascent.slice(1)];
  const length = RouteTrack.lengthOf(plan);
  // The climb is measured back from the top: whatever the bends add goes to the approach.
  const before = length - figures.length;
  const footZ = b.z - figures.gain;
  // What is built is built on the approach: the climb itself is as it is on race day.
  const built = new Builder(road, a, b, length, index, before - FEATURE_GAP_M);
  const hills = profile(a.z, footZ, before, style, road.relief ?? style.relief, rng, built);
  const elevation = hills.keys.map(([f, z]): ElevationKey => [(f * before) / length, z]);
  let at = before;
  let z = footZ;
  for (const [metres, percent] of climb.profile) {
    at += metres;
    z += (metres * percent) / 100;
    elevation.push([at / length, z]);
  }
  const cobbles: [number, number][] = climb.cobbles
    ? [[(before + climb.cobbles[0]) / length, (before + climb.cobbles[1]) / length]]
    : [];
  built.finish(hills.flats, false);
  return {
    plan,
    elevation,
    cobbles,
    length,
    climb: { id, from: before / length, to: 1 },
    features: built.features,
  };
}

/** A climb in zigzags: legs across the slope, joined by hairpins. */
function switchbacks(
  a: { x: number; y: number },
  ux: number,
  uy: number,
  D: number,
  wanted: number,
  rng: SeededRandom,
  legs = 0,
): PlanPoint[] {
  const n = legs || Math.max(2, Math.round(wanted / HAIRPIN_LEG_M));
  const advance = D / n;
  const width = Math.sqrt(Math.max(0, (wanted / n) ** 2 - advance ** 2));
  const plan: PlanPoint[] = [[a.x, a.y]];
  const side = rng.next() < 0.5 ? -1 : 1;
  for (let k = 0; k < n; k++) {
    const along = advance * (k + 0.5);
    const across = (k % 2 === 0 ? 1 : -1) * side * (width / 2) * (0.85 + rng.next() * 0.3);
    plan.push([a.x + ux * along - uy * across, a.y + uy * along + ux * across]);
  }
  plan.push([a.x + ux * D, a.y + uy * D]);
  return plan;
}

/** A gentle road straight at a hill: a long, soft bend or two. */
function sweeping(
  a: { x: number; y: number },
  ux: number,
  uy: number,
  D: number,
  amp: number,
  wl: number,
  rng: SeededRandom,
): PlanPoint[] {
  const phase = rng.next() * Math.PI * 2;
  const n = Math.max(2, Math.ceil(D / Math.min(140, wl / 3)));
  const plan: PlanPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const along = (i / n) * D;
    const calm = Math.min(1, along / CALM_ENDS_M, (D - along) / CALM_ENDS_M);
    const across = amp * calm * Math.sin((along / wl) * Math.PI * 2 + phase);
    plan.push([a.x + ux * along - uy * across, a.y + uy * along + ux * across]);
  }
  return plan;
}

/** One piece of a winding road: from `at` metres, `length` long, moving the road sideways. */
interface Piece {
  move: RoadMove;
  at: number;
  length: number;
  /** Sideways offset at its start and its end, metres. */
  from: number;
  to: number;
  /** Esses: their size and how many half-waves. */
  wiggle: number;
  waves: number;
  /** Corners: the share of the piece spent turning at each end. */
  turn: number;
}

/**
 * Where a piece puts the road, metres to the left of the straight line, at share `t` of it.
 * A corner turns at both ends and runs straight between (sharp when `turn` is small); a
 * sweep turns all the way; esses weave about a line.
 */
export function pieceOffset(p: Piece, t: number): number {
  const d = p.to - p.from;
  switch (p.move) {
    case 'straight':
      return p.from;
    case 'sweep':
      return p.from + d * (0.5 - 0.5 * Math.cos(Math.PI * t));
    case 'corner':
      return p.from + d * ramp(t, p.turn);
    case 'esses':
      return p.from + d * t + p.wiggle * Math.sin(Math.PI * p.waves * t);
  }
}

/** 0 to 1 with a constant speed in the middle and an even start and stop over `e` each. */
function ramp(t: number, e: number): number {
  const v = 1 / (1 - e);
  if (t < e) return (v * t * t) / (2 * e);
  if (t > 1 - e) return 1 - (v * (1 - t) * (1 - t)) / (2 * e);
  return v * (e / 2 + (t - e));
}

/**
 * A country road from the region's pieces: a straight, a sweep, a corner, esses, one after
 * the other in the region's mix, wandering off the straight line and back. Calm near both
 * junctions, and back on the line at the end.
 */
function winding(
  a: { x: number; y: number },
  ux: number,
  uy: number,
  D: number,
  style: RoadStyle,
  bends: number,
  rng: SeededRandom,
): PlanPoint[] {
  const pieces = layPieces(D, style, bends, rng);
  const plan: PlanPoint[] = [];
  const n = Math.max(2, Math.ceil(D / PLAN_STEP_M));
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const along = (i / n) * D;
    while (k < pieces.length - 1 && along > pieces[k].at + pieces[k].length) k++;
    const p = pieces[k];
    const t = p ? Math.min(1, Math.max(0, (along - p.at) / p.length)) : 0;
    const across = p ? pieceOffset(p, t) : 0;
    plan.push([a.x + ux * along - uy * across, a.y + uy * along + ux * across]);
  }
  return plan;
}

/** The pieces of a winding road `D` long (see `winding`). */
export function layPieces(D: number, style: RoadStyle, bends: number, rng: SeededRandom): Piece[] {
  const amp = style.bends * bends;
  const wl = style.wavelength;
  // How far the road may stray from the straight line, metres.
  const room = Math.min(Math.max(amp * 2.2, 30), D * 0.16);
  const mix = { ...EVEN_MIX, ...style.moves };
  const moves = Object.keys(mix) as RoadMove[];
  const total = moves.reduce((sum, m) => sum + mix[m], 0);
  const pick = (): RoadMove => {
    let r = rng.next() * total;
    for (const m of moves) if ((r -= mix[m]) <= 0) return m;
    return 'straight';
  };
  const pieces: Piece[] = [];
  const add = (p: Omit<Piece, 'wiggle' | 'waves' | 'turn'> & Partial<Piece>) =>
    pieces.push({ wiggle: 0, waves: 2, turn: 0.3, ...p });
  let at = 0;
  let off = 0;
  add({ move: 'straight', at, length: CALM_ENDS_M, from: 0, to: 0 });
  at = CALM_ENDS_M;
  const homeward = D - CALM_ENDS_M - HOMEWARD_M;
  // A new offset `size` away, the other way when the road is far out already.
  const aim = (size: number) => {
    const side = Math.abs(off) > room * 0.4 ? -Math.sign(off) : rng.next() < 0.5 ? -1 : 1;
    return Math.max(-room, Math.min(room, off + side * size));
  };
  let last: RoadMove | null = null;
  while (at < homeward - 60) {
    let move = pick();
    if (move === last && move !== 'sweep') move = pick();
    const left = homeward - at;
    let length: number;
    let to = off;
    const extra: Partial<Piece> = {};
    switch (move) {
      case 'straight':
        length = (150 + rng.next() * 650) * (0.6 + 0.8 * rng.next());
        break;
      case 'sweep':
        length = wl * (0.5 + rng.next() * 0.9);
        to = aim(amp * (0.6 + rng.next() * 1.1));
        break;
      case 'corner': {
        // Two sharp turns and a straight between: a few tens of metres off to one side.
        const shift = Math.min(room, amp * (0.4 + rng.next() * 0.9) + 15);
        to = aim(shift);
        length = Math.abs(to - off) * (0.55 + rng.next() * 1.6) + 30;
        extra.turn = 0.12 + rng.next() * 0.18;
        break;
      }
      case 'esses': {
        const waves = 2 * (1 + rng.int(0, 2));
        length = wl * (0.25 + rng.next() * 0.2) * waves;
        extra.waves = waves;
        extra.wiggle = Math.min(room - Math.abs(off), amp * (0.25 + rng.next() * 0.35));
        to = off;
        break;
      }
    }
    length = Math.min(length, left);
    if (length < 50) break;
    add({ move, at, length, from: off, to, ...extra });
    at += length;
    off = to;
    last = move;
  }
  // Home to the straight line, and the calm end into the junction.
  const back = D - CALM_ENDS_M - at;
  if (back > 0) add({ move: 'sweep', at, length: back, from: off, to: 0 });
  add({ move: 'straight', at: D - CALM_ENDS_M, length: CALM_ENDS_M, from: 0, to: 0 });
  return pieces;
}

/** A hill (or, with `h` below zero, a dip) on the way: `h` metres over `length`, from `at`. */
interface Bump {
  at: number;
  length: number;
  h: number;
  kind: 'drag' | 'wall' | 'roller' | 'dip' | 'ramp';
}

/**
 * The road's elevation by share of its length: a steady way from one end to the other plus
 * hills one after the other, each of its own kind, each no steeper than the region allows
 * (which is where the Ardennes get their short walls). Some are built on (see `Builder`): a
 * tunnel through a big hill, a bridge at the bottom of a dip, a ramp up over another road.
 * Also gives the level stretches between the hills (metres), where more can be built.
 */
function profile(
  z0: number,
  z1: number,
  length: number,
  style: RoadStyle,
  relief: number,
  rng: SeededRandom,
  built: Builder,
): { keys: ElevationKey[]; flats: [number, number][] } {
  const baseGrade = Math.abs(z1 - z0) / length;
  const room = Math.max(0, style.maxGrade * 0.92 - baseGrade);
  const bumps: Bump[] = [];
  const flats: [number, number][] = [];
  // As tall as it may be over its length: a cosine hill `h` high over `L` is π·h/L steep.
  const capped = (h: number, len: number) =>
    Math.sign(h) * Math.min(Math.abs(h), (room * len) / Math.PI);
  let at = LEVEL_ENDS_M + rng.next() * 250;
  let flatFrom = 0;
  const end = length - LEVEL_ENDS_M;
  const r = Math.max(0.5, relief);
  while (at < end - 100) {
    const pick = rng.next();
    const gap = 40 + rng.next() * 260;
    let kind: Bump['kind'];
    let len: number;
    let h: number;
    let count = 1;
    if (pick < 0.18) {
      // Level road for a while.
      const level = 250 + rng.next() * 900;
      flats.push([flatFrom, Math.min(end, at + level)]);
      at += level;
      flatFrom = at;
      continue;
    } else if (pick < 0.48) {
      kind = 'drag';
      len = style.reliefWavelength * (0.5 + rng.next() * 0.9);
      h = r * (0.6 + rng.next() * 0.9);
    } else if (pick < 0.66) {
      kind = 'wall';
      len = 120 + rng.next() * 280;
      h = r * (0.3 + rng.next() * 0.5);
    } else if (pick < 0.8) {
      kind = 'roller';
      count = 3 + rng.int(0, 2);
      len = 140 + rng.next() * 140;
      h = r * (0.12 + rng.next() * 0.2);
    } else {
      kind = 'dip';
      len = style.reliefWavelength * (0.3 + rng.next() * 0.6);
      h = -r * (0.4 + rng.next() * 0.7);
    }
    if (at + len * count > end) break;
    flats.push([flatFrom, at]);
    for (let i = 0; i < count; i++) {
      bumps.push({ at, length: len, h: capped(h * (0.8 + rng.next() * 0.4), len), kind });
      at += len;
    }
    flatFrom = at;
    at += gap;
  }
  flats.push([flatFrom, length]);
  // A ramp up over another road, if the region builds one, on a level stretch long enough.
  const ramp = built.flyover(flats, room);
  if (ramp) bumps.push({ ...ramp, kind: 'ramp' });
  for (const b of bumps) built.onBump(b);
  const n = Math.max(4, Math.round(length / PROFILE_STEP_M));
  const keys: ElevationKey[] = [];
  let k = 0;
  bumps.sort((x, y) => x.at - y.at);
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * length;
    while (k < bumps.length - 1 && d > bumps[k].at + bumps[k].length) k++;
    const b = bumps[k];
    const t = b ? (d - b.at) / b.length : -1;
    const hill = b && t >= 0 && t <= 1 ? b.h * (0.5 - 0.5 * Math.cos(2 * Math.PI * t)) : 0;
    keys.push([i / n, z0 + (z1 - z0) * (i / n) + hill]);
  }
  return { keys, flats: flats.filter(([x, y]) => y - x > 0) };
}

/** A village at a place: how far its houses line the roads out of it, and how they look. */
export interface Town {
  metres: number;
  style: TownStyle;
  /** A gate in its wall where each road comes in. */
  gate: boolean;
}

/** The top of a famous climb is a summit, not a village street. */
const SUMMITS = new Set(WORLD.roads.filter((r) => r.climb).map((r) => r.to));
const towns = new Map<string, Town | null>();

/** The village at a place, if it is one. Seeded by the place: the same from every road. */
export function townAt(node: WorldNode, index: WorldIndex = WORLD_INDEX): Town | null {
  const cached = towns.get(node.id);
  if (cached !== undefined) return cached;
  const style = REGIONS[node.region].built?.town;
  const rng = new SeededRandom(seedFrom(`${node.id}:town`));
  let town: Town | null = null;
  if (style && !SUMMITS.has(node.id) && rng.next() < style.share) {
    // A crossroads of many roads is a bigger place.
    const big = index.roadsAt(node.id).length >= 4 ? 90 : 0;
    const gates = REGIONS[node.region].built?.gates ?? 0;
    town = { metres: 140 + big + rng.next() * 180, style, gate: rng.next() < gates };
  }
  if (index === WORLD_INDEX) towns.set(node.id, town);
  return town;
}

/**
 * What a road goes through, under and over, as it is designed: the villages at its ends,
 * then (as the hills are laid out) tunnels and river bridges, then what fits in what is
 * left. Nothing overlaps, and everything keeps clear of the junctions' signposts.
 */
class Builder {
  readonly features: RoadFeature[] = [];
  private readonly taken: [number, number][] = [];
  private readonly rng: SeededRandom;

  constructor(
    road: WorldRoad,
    private readonly a: WorldNode,
    private readonly b: WorldNode,
    private readonly length: number,
    index: WorldIndex,
    /** Nothing is built past this (the foot of a famous climb), metres. */
    private readonly limit = length,
  ) {
    this.rng = new SeededRandom(seedFrom(`${road.id}:built`));
    const L = length;
    const ta = townAt(a, index);
    // Short roads keep some open country between two villages.
    const most = L * 0.3;
    if (ta) {
      const m = Math.min(ta.metres, most);
      this.put('town', 0, m);
      if (ta.gate) this.put('gate', m, m);
    }
    const tb = road.climb ? null : townAt(b, index);
    if (tb) {
      const m = Math.min(tb.metres, most);
      this.put('town', L - m, L);
      if (tb.gate) this.put('gate', L - m, L - m);
    }
  }

  /** What the region at `d` metres builds. */
  private builtAt(d: number): Built {
    return REGIONS[(d < this.length / 2 ? this.a : this.b).region].built ?? {};
  }

  private free(from: number, to: number): boolean {
    if (from < FEATURE_GAP_M || to > Math.min(this.limit, this.length - FEATURE_GAP_M))
      return false;
    return this.taken.every(([x, y]) => to + FEATURE_GAP_M < x || from - FEATURE_GAP_M > y);
  }

  private put(kind: FeatureKind, from: number, to: number): void {
    this.taken.push([from, to]);
    this.features.push({ kind, from: from / this.length, to: to / this.length });
  }

  /** A hill or a dip as it is laid out: a big hill may be tunnelled, a dip may hold a river. */
  onBump(b: Bump): void {
    const mid = b.at + b.length / 2;
    const built = this.builtAt(mid);
    if (b.kind === 'ramp') {
      this.put('flyover', mid - 14, mid + 14);
      return;
    }
    if (b.h >= TUNNEL_HILL_M && b.kind === 'drag' && this.rng.next() < (built.tunnels ?? 0)) {
      const half = Math.min(TUNNEL_HALF_M, b.length * 0.3);
      if (half > 70 && this.free(mid - half, mid + half)) {
        this.put('tunnel', mid - half, mid + half);
        b.h = 0;
      }
    } else if (b.h <= -RIVER_DIP_M && this.rng.next() < (built.rivers ?? 0)) {
      const half = Math.min(60, Math.max(18, b.length * 0.06));
      if (this.free(mid - half, mid + half)) this.put('bridge', mid - half, mid + half);
    }
  }

  /** Where the road climbs over another road (a level stretch for the ramps), if it does. */
  flyover(flats: [number, number][], room: number): Omit<Bump, 'kind'> | null {
    const L = this.length;
    const share = (this.builtAt(L / 2).flyovers ?? 0) as number;
    if (!(this.rng.next() < share) || room <= 0) return null;
    const len = Math.max(260, (Math.PI * FLYOVER_RISE_M) / room);
    const fits = flats.filter(([x, y]) => y - x > len + 80 && this.free(x + 40, x + 40 + len));
    if (!fits.length) return null;
    const [x] = fits[this.rng.int(0, fits.length - 1)];
    return { at: x + 40, length: len, h: FLYOVER_RISE_M };
  }

  /** The rest: short tunnels through rock, bridges on the flat, overpasses, an avenue. */
  finish(flats: [number, number][], zigzag: boolean): void {
    const rng = this.rng;
    const L = Math.min(this.limit, this.length);
    const somewhere = (len: number, within?: [number, number][]): number | null => {
      for (let tries = 0; tries < 12; tries++) {
        const span = within?.length ? within[rng.int(0, within.length - 1)] : [0, L];
        const room = span[1] - span[0] - len;
        if (room <= 0) continue;
        const from = span[0] + rng.next() * room;
        if (this.free(from, from + len)) return from;
      }
      return null;
    };
    const count = (mean: number) => Math.floor(mean + rng.next());
    const mid = this.builtAt(L / 2);
    // Hairpins climb the open mountainside: no spur to tunnel through.
    for (let i = zigzag ? 0 : count(mid.spurs ?? 0); i > 0; i--) {
      const len = 80 + rng.next() * 160;
      const at = somewhere(len);
      if (at !== null) this.put('tunnel', at, at + len);
    }
    for (let i = count(mid.bridges ?? 0); i > 0; i--) {
      const len = 24 + rng.next() * 50;
      const at = somewhere(len, flats);
      if (at !== null) this.put('bridge', at, at + len);
    }
    // Where no ramp fitted, the other road may run below in a cutting: a short bridge on the flat.
    if (!this.features.some((f) => f.kind === 'flyover') && rng.next() < (mid.flyovers ?? 0)) {
      const at = somewhere(28, flats);
      if (at !== null) this.put('flyover', at, at + 28);
    }
    if (rng.next() < (mid.overpasses ?? 0)) {
      const at = somewhere(12);
      if (at !== null)
        this.put(mid.overpass === 'viaduct' ? 'viaduct' : 'overpass', at + 6, at + 6);
    }
    if (mid.avenue && rng.next() < (mid.avenues ?? 0)) {
      const len = 350 + rng.next() * 700;
      const at = somewhere(len);
      if (at !== null) this.put('avenue', at, at + len);
    }
    this.features.sort((x, y) => x.from - y.from);
  }
}

function polyline(points: readonly PlanPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return total;
}

/** Heading (radians, 0 east, counter-clockwise) a road leaves `nodeId` with. */
export function departureHeading(road: WorldRoad, nodeId: string): number {
  const plan = designOf(road).plan;
  const [p, q] =
    road.from === nodeId ? [plan[0], plan[1]] : [plan[plan.length - 1], plan[plan.length - 2]];
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
}

const designs = new Map<string, RoadDesign>();

/** The design of a road, remembered (it is small). */
export function designOf(road: WorldRoad): RoadDesign {
  let d = designs.get(road.id);
  if (!d) designs.set(road.id, (d = designRoad(road)));
  return d;
}

const TRACKS_KEPT = 12;
const tracks = new Map<string, RouteTrack>();

/**
 * The road as a 5 m track from `from` to `to`, its ends exactly on the two places. The last
 * few are remembered (a ride often comes back the way it went).
 */
export function roadTrack(road: WorldRoad, index: WorldIndex = WORLD_INDEX): RouteTrack {
  const cached = tracks.get(road.id);
  if (cached) {
    tracks.delete(road.id);
    tracks.set(road.id, cached);
    return cached;
  }
  const design = index === WORLD_INDEX ? designOf(road) : designRoad(road, index);
  const track = design.climb
    ? RouteTrack.fromPlan(design.plan, design.elevation, false, SURVEYED)
    : RouteTrack.fromPlan(design.plan, design.elevation, false);
  // Smoothing moves the ends a little: put them back on the places, where the next road
  // starts, and the foot of a famous climb back at its height, so it climbs what it climbs.
  const zs = track.zs;
  const last = zs.length - 1;
  const top = index.node(road.to)!.z;
  const pins: [at: number, z: number][] = [
    [0, index.node(road.from)!.z],
    [last, top],
  ];
  if (design.climb) {
    const gain = climbFigures(monumentClimb(design.climb.id)).gain;
    pins.splice(1, 0, [Math.round(design.climb.from * last), top - gain]);
  }
  const offsets = pins.map(([at, z]) => z - zs[at]);
  for (let p = 1; p < pins.length; p++) {
    const [i0, i1] = [pins[p - 1][0], pins[p][0]];
    // Each pin is moved once, by the stretch that ends at it (the first by the one it starts).
    for (let i = p === 1 ? i0 : i0 + 1; i <= i1; i++)
      zs[i] += offsets[p - 1] + (offsets[p] - offsets[p - 1]) * ((i - i0) / (i1 - i0));
  }
  tracks.set(road.id, track);
  if (tracks.size > TRACKS_KEPT) tracks.delete(tracks.keys().next().value!);
  return track;
}
