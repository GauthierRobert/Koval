/**
 * The road of one ride through the world, built as it is ridden. It starts at a place the
 * rider picked and is made of legs, one road each. At the end of the last leg lies the next
 * junction: its roads are offered, one picked at random until the rider picks another, and
 * that road is built too (provisionally) so the way ahead always exists. The choice is final
 * `LOCK_M` before the junction, which is farther than the picture shows: the road beyond is
 * never seen to change. Legs far behind are dropped, so a ride of hundreds of kilometres
 * holds a few roads at a time.
 *
 * Distances are metres ridden since the start; they never wrap.
 */
import { REGIONS } from '../maps/world/world-regions';
import { FeatureKind, RegionId, WorldNode, WorldRoad } from '../maps/world/world-types';
import { WORLD_INDEX, WorldIndex } from '../maps/world/world-map';
import { climbFigures, monumentClimb } from '../maps/world/monument-climbs';
import { departureHeading, designOf, roadTrack } from '../maps/world/road-design';
import { Climb, findClimbs } from './climb-segments';
import { emptySample, TrackSample } from './route-track';
import { SeededRandom } from './seeded-random';

/** The next road is final this far before the junction: more than the drawn road. */
export const LOCK_M = 1700;
/** Legs ending farther behind than this are dropped. */
const KEEP_BEHIND_M = 3000;
const STEP = 5;
const GRADIENT_SPAN = 15;

export type Turn = 'left' | 'straight' | 'right' | 'back';

export interface RoadOption {
  road: WorldRoad;
  /** Ridden from its `to` end to its `from` end. */
  reverse: boolean;
  to: WorldNode;
  turn: Turn;
  /** Change of direction at the junction, radians (positive: to the left). */
  angle: number;
}

export interface Leg {
  road: WorldRoad;
  reverse: boolean;
  from: WorldNode;
  to: WorldNode;
  /** How the leg was turned into at its start. */
  turn: Turn;
  /** Ride distance of its start, and its length, metres. */
  start: number;
  length: number;
  /** Every 5 m, in the direction of travel. */
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
  /** Cobbled stretches, metres from the leg's start. */
  cobbles: [number, number][];
  /** Climbs, metres from the leg's start. */
  climbs: Climb[];
  /** Tunnels, bridges, villages..., metres from the leg's start, in the order ridden. */
  features: LegFeature[];
}

/** A tunnel, a bridge, a village... on a leg (see `RoadFeature`). */
export interface LegFeature {
  kind: FeatureKind;
  /** Metres from the leg's start; equal for what spans the road (an overpass, a gate). */
  from: number;
  to: number;
  /** The feature's place in its road's design: what makes each one look its own way. */
  index: number;
}

/** The junction ahead whose road is still to choose. */
export interface Junction {
  node: WorldNode;
  /** Ride distance of the junction. */
  at: number;
  /** Left to right. */
  options: RoadOption[];
  chosen: number;
  /** The rider chose (else the game did, at random). */
  byUser: boolean;
}

export interface RouteStart {
  node: string;
  /** The first road (none or unknown: one at random). */
  road?: string | null;
}

export class WorldRoute {
  readonly loop = false;
  /** A ride through the world never comes round to its start. */
  readonly length = Infinity;
  readonly step = STEP;
  /** Bumped whenever the road ahead changes: the picture must be rebuilt. */
  version = 0;
  /** Every road ridden or committed to on this ride. */
  readonly ridden = new Set<string>();
  readonly start: WorldNode;
  private legs: Leg[] = [];
  /** Legs that are final (the one after them, if any, is the provisional one). */
  private committed = 0;
  private open!: Junction;
  private readonly rng: SeededRandom;
  private readonly onCommit: (leg: Leg) => void;
  /** Roads made final on this ride so far (the legs far behind are let go, not this count). */
  private taken: string[] = [];
  /** The roads of an earlier ride from this start (see `follow`). */
  private favoured?: readonly string[];

  constructor(
    start: RouteStart,
    seed: number,
    onCommit: (leg: Leg) => void = () => undefined,
    private readonly index: WorldIndex = WORLD_INDEX,
  ) {
    this.rng = new SeededRandom(seed);
    this.onCommit = onCommit;
    this.start = index.node(start.node) ?? index.world.nodes[0];
    const roads = index.roadsAt(this.start.id);
    const first =
      roads.find((r) => r.id === start.road) ?? roads[this.rng.int(0, roads.length - 1)];
    const leg = this.makeLeg(first, this.start, 'straight', 0);
    this.legs.push(leg);
    this.committed = 1;
    this.commit(leg);
    this.openJunction();
  }

  /** The junction ahead with its roads, until its road is final. */
  get junction(): Junction {
    return this.open;
  }

  /** Every leg held: the committed ones then the provisional one. */
  get heldLegs(): readonly Leg[] {
    return this.legs;
  }

  /** Where the road is known to, metres. */
  get end(): number {
    const last = this.legs[this.legs.length - 1];
    return last.start + last.length;
  }

  /**
   * The roads an earlier ride took from this start (`legKey`s in order): left to itself at a
   * junction, this ride takes the same one for as long as it has followed them.
   */
  follow(roads: readonly string[] | undefined): void {
    this.favoured = roads;
    this.prefer();
  }

  /** Every road made final on this ride so far, in order (`legKey`s). */
  get roads(): readonly string[] {
    return this.taken;
  }

  /** Picks the road the rider will take at the open junction (`byUser` false: the game's pick). */
  choose(index: number, byUser = true): void {
    const j = this.open;
    if (index < 0 || index >= j.options.length) return;
    j.byUser = byUser;
    if (index === j.chosen) return;
    j.chosen = index;
    this.legs[this.legs.length - 1] = this.legFor(j.options[index], j.at);
    this.version++;
  }

  /**
   * Call as the rider moves on. Makes the junction's road final once it is near, opens the
   * next one, and lets go of the roads far behind. True when the road ahead changed.
   */
  update(riderD: number): boolean {
    let changed = false;
    while (riderD >= this.open.at - LOCK_M) {
      this.committed++;
      this.commit(this.legs[this.committed - 1]);
      this.openJunction();
      changed = true;
    }
    while (
      this.legs.length > 2 &&
      this.legs[0].start + this.legs[0].length < riderD - KEEP_BEHIND_M
    ) {
      this.legs.shift();
      this.committed--;
    }
    if (changed) this.version++;
    return changed;
  }

  /** The leg under distance `d` (clamped to the legs held). */
  legAt(d: number): Leg {
    const legs = this.legs;
    let lo = 0;
    let hi = legs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (legs[mid].start <= d) lo = mid;
      else hi = mid - 1;
    }
    return legs[lo];
  }

  /** The next place ahead of `d` and how the road turns there; null past the known road. */
  nextTurn(d: number): { at: number; node: WorldNode; turn: Turn; to: WorldNode } | null {
    for (const leg of this.legs)
      if (leg.start > d) return { at: leg.start, node: leg.from, turn: leg.turn, to: leg.to };
    return null;
  }

  /** The region the rider is in at `d`: the one of the nearer end of the leg. */
  regionAt(d: number): RegionId {
    const leg = this.legAt(d);
    return (d - leg.start) / leg.length < 0.5 ? leg.from.region : leg.to.region;
  }

  wrap(distance: number): number {
    return Math.max(0, distance);
  }

  elevationAt(d: number): number {
    return this.lerp('zs', d);
  }

  gradientAt(d: number): number {
    return (
      (this.elevationAt(d + GRADIENT_SPAN) - this.elevationAt(d - GRADIENT_SPAN)) /
      (2 * GRADIENT_SPAN)
    );
  }

  sample(d: number, out: TrackSample = emptySample()): TrackSample {
    out.distance = d;
    out.x = this.lerp('xs', d);
    out.y = this.lerp('ys', d);
    out.z = this.elevationAt(d);
    out.heading = Math.atan2(
      this.lerp('ys', d + 2) - this.lerp('ys', d - 2),
      this.lerp('xs', d + 2) - this.lerp('xs', d - 2),
    );
    out.gradient = this.gradientAt(d);
    return out;
  }

  private lerp(table: 'xs' | 'ys' | 'zs', d: number): number {
    const leg = this.legAt(d);
    const values = leg[table];
    const n = values.length;
    const f = Math.min(n - 1, Math.max(0, (d - leg.start) / STEP));
    const i = Math.min(n - 2, Math.floor(f));
    return values[i] + (values[i + 1] - values[i]) * (f - i);
  }

  private commit(leg: Leg): void {
    this.ridden.add(leg.road.id);
    this.taken.push(legKey(leg));
    this.onCommit(leg);
  }

  /** Turns the open junction towards the road being followed, unless the rider chose. */
  private prefer(): void {
    const j = this.open;
    const roads = this.favoured;
    if (!roads || j.byUser || this.taken.some((key, i) => key !== roads[i])) return;
    const wanted = j.options.findIndex((o) => legKey(o) === roads[this.taken.length]);
    if (wanted < 0 || wanted === j.chosen) return;
    j.chosen = wanted;
    this.legs[this.legs.length - 1] = this.legFor(j.options[wanted], j.at);
    this.version++;
  }

  /**
   * The road grandma takes when the rider does not choose: one not ridden yet on this ride, and
   * rather one that leads to a place she can leave by a new road too, so that the ride goes
   * round and never back over its own tracks while there is another way. Once every road here
   * has been ridden, the one ridden longest ago.
   */
  private wayOn(options: readonly RoadOption[]): number {
    const isNew = (road: WorldRoad) => !this.ridden.has(road.id);
    const goesOn = (o: RoadOption) =>
      this.index.roadsAt(o.to.id).some((road) => road !== o.road && isNew(road));
    const fresh = options.filter((o) => isNew(o.road));
    const best = fresh.filter(goesOn);
    const from = best.length ? best : fresh;
    if (from.length) return options.indexOf(from[this.rng.int(0, from.length - 1)]);
    const last = options.map((o) =>
      Math.max(this.taken.lastIndexOf(`${o.road.id}>`), this.taken.lastIndexOf(`${o.road.id}<`)),
    );
    return last.indexOf(Math.min(...last));
  }

  /** Opens the junction at the end of the last committed leg, with a road picked for it. */
  private openJunction(): void {
    const arriving = this.legs[this.committed - 1];
    const node = arriving.to;
    const at = arriving.start + arriving.length;
    const n = arriving.xs.length - 1;
    const arrival = Math.atan2(
      arriving.ys[n] - arriving.ys[n - 2],
      arriving.xs[n] - arriving.xs[n - 2],
    );
    const others = this.index.roadsAt(node.id).filter((r) => r.id !== arriving.road.id);
    // A dead end: back the way we came.
    const roads = others.length ? others : [arriving.road];
    const options = roads
      .map((road): RoadOption => {
        let angle = departureHeading(road, node.id) - arrival;
        angle -= Math.round(angle / (Math.PI * 2)) * Math.PI * 2;
        const back = road === arriving.road;
        if (back) angle = Math.PI;
        return {
          road,
          reverse: road.to === node.id,
          to: this.index.otherEnd(road, node.id),
          turn: back ? 'back' : turnOf(angle),
          angle,
        };
      })
      .sort((a, b) => b.angle - a.angle);
    oneStraight(options);
    const chosen = this.wayOn(options);
    this.open = { node, at, options, chosen, byUser: false };
    this.legs.length = this.committed;
    this.legs.push(this.legFor(options[chosen], at));
    this.prefer();
  }

  private legFor(option: RoadOption, start: number): Leg {
    const from = option.reverse
      ? this.index.node(option.road.to)!
      : this.index.node(option.road.from)!;
    return this.makeLeg(option.road, from, option.turn, start);
  }

  private makeLeg(road: WorldRoad, from: WorldNode, turn: Turn, start: number): Leg {
    const reverse = road.from !== from.id;
    const track = roadTrack(road, this.index);
    const flip = (a: Float32Array) => (reverse ? a.slice().reverse() : a);
    const xs = flip(track.xs);
    const ys = flip(track.ys);
    const zs = flip(track.zs);
    const length = track.length;
    const design = designOf(road);
    const cobbles = design.cobbles.map(([a, b]): [number, number] =>
      reverse ? [(1 - b) * length, (1 - a) * length] : [a * length, b * length],
    );
    const features = design.features
      .map((f, index): LegFeature =>
        reverse
          ? { kind: f.kind, from: (1 - f.to) * length, to: (1 - f.from) * length, index }
          : { kind: f.kind, from: f.from * length, to: f.to * length, index },
      )
      .sort((x, y) => x.from - y.from);
    const elevationAt = (d: number) => {
      const f = Math.min(zs.length - 1, Math.max(0, d / STEP));
      const i = Math.min(zs.length - 2, Math.floor(f));
      return zs[i] + (zs[i + 1] - zs[i]) * (f - i);
    };
    return {
      road,
      reverse,
      from,
      to: this.index.otherEnd(road, from.id),
      turn,
      start,
      length,
      xs,
      ys,
      zs,
      cobbles,
      climbs: climbsOf(road, reverse, length, elevationAt),
      features,
    };
  }
}

/**
 * The climbs of a road ridden one way: the ones its elevation shows and, up the road that
 * ends with one, the famous climb itself, from its foot to the place at the top.
 */
function climbsOf(
  road: WorldRoad,
  reverse: boolean,
  length: number,
  elevationAt: (d: number) => number,
): Climb[] {
  const famous = designOf(road).climb;
  if (!famous || reverse) return findClimbs({ length, elevationAt });
  const climb = monumentClimb(famous.id);
  const start = Math.round((famous.from * length) / STEP) * STEP;
  const gain = elevationAt(length) - elevationAt(start);
  return [
    ...findClimbs({ length: start, elevationAt }),
    {
      start,
      end: length,
      gain,
      gradient: gain / (length - start),
      name: climb.name,
      id: famous.id,
      steepest: climbFigures(climb).steepest,
    },
  ];
}

/** A road and the way it is ridden, as ghosts remember it. */
export const legKey = (leg: { road: WorldRoad; reverse: boolean }): string =>
  `${leg.road.id}${leg.reverse ? '<' : '>'}`;

/** How another road leaves the junction: a U-turn is only ever the road one came by. */
function turnOf(angle: number): Turn {
  const deg = (angle * 180) / Math.PI;
  if (Math.abs(deg) < 28) return 'straight';
  return deg > 0 ? 'left' : 'right';
}

/**
 * Where five or six roads meet, two can leave nearly dead ahead: only the nearer one is
 * "straight on", the other bears left or right of it, so the card never shows the same
 * arrow for both.
 */
function oneStraight(options: RoadOption[]): void {
  const ahead = options.filter((o) => o.turn === 'straight');
  if (ahead.length < 2) return;
  const straight = ahead.reduce((a, b) => (Math.abs(b.angle) < Math.abs(a.angle) ? b : a));
  for (const o of ahead) if (o !== straight) o.turn = o.angle > straight.angle ? 'left' : 'right';
}

/** The events that can happen at `d`: the region's own. */
export function eventsAt(route: WorldRoute, d: number) {
  return REGIONS[route.regionAt(d)].events;
}
