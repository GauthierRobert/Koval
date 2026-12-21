/**
 * The far scenery of the full landscape (the renderer's `Detail.rich`): what stands out in
 * the fields, well beyond what lines the road. Not the roadside scenery again, thinner: a
 * countryside is made of things that belong together and of the room between them. So the
 * fields are planted in compositions, one after the other on each side of the road:
 *
 * - a wood: trees of the region mixed, tall and small, thick in the middle;
 * - a row: one kind of tree at even steps, along a lane or across the fields;
 * - an orchard in ranks, a hedge across the fields;
 * - a hamlet: a few houses and the trees around them, a village around its church;
 * - a sight of the region seen from afar: a windmill, a castle, a pit head;
 * - a herd, a tractor at work, a few things scattered in a field, or nothing at all.
 *
 * Everything comes from what the region declares (scenery, landmarks, events), so a region
 * needs nothing more for it. Pure, and on dice of its own: what stands by the road is the same with or without it.
 */
import type { Region, RegionScenery } from '../maps/world/world-types';
import { Placed, Terrain } from './sketch-course';
import type { SpriteKind } from './sketch-sprites';

/** The compositions stand between these distances from the road, metres. */
export const FAR_FROM_M = 48;
export const FAR_TO_M = 230;
/** From one composition to the next along the road, metres. */
const STEP_M = [42, 118] as const;

const TREES: ReadonlySet<SpriteKind> = new Set([
  'poplar',
  'oak',
  'pine',
  'cypress',
  'palm',
  'cactus',
  'kapok',
  'banana',
  'acacia',
  'baobab',
  'cherry',
  'bamboo',
  'charred',
  'coral',
  'kelp',
  'cumulus',
  'birch',
  'willow',
]);
/** Trees that are planted in rows: along an avenue, a canal, the edge of a field. */
const IN_ROWS: ReadonlySet<SpriteKind> = new Set([
  'poplar',
  'cypress',
  'palm',
  'birch',
  'willow',
  'cherry',
  'bamboo',
]);
/** Of those, the ones planted in rows only on farmed land. */
const WILD_IN_ROWS: ReadonlySet<SpriteKind> = new Set(['birch']);
const LOW: ReadonlySet<SpriteKind> = new Set([
  'bush',
  'rock',
  'lavarock',
  'fern',
  'bale',
  'crater',
  'serac',
]);
/** What is left above the tree line. */
const STONE: ReadonlySet<SpriteKind> = new Set(['rock', 'lavarock', 'serac', 'crater']);
const HOMES: ReadonlySet<SpriteKind> = new Set([
  'house',
  'cottage',
  'chalet',
  'villa',
  'hut',
  'igloo',
  'tent',
  'barn',
]);
const HERDS: ReadonlySet<SpriteKind> = new Set([
  'cow',
  'sheep',
  'highlandcow',
  'giraffe',
  'elephant',
  'camel',
  'penguin',
  'marmot',
]);

/** A region's landmarks that also read from far out in the fields. */
const SIGHTS: ReadonlySet<SpriteKind> = new Set([
  'windmill',
  'castle',
  'church',
  'ruin',
  'stones',
  'pagoda',
  'headframe',
]);
/** A stretch of hedge is this long, metres at size 1 (from hedge.svg). */
const HEDGE_M = 12;

/** The dice: `next` in [0, 1), `int` between two whole numbers, both included. */
export interface FarDice {
  next(): number;
  int(lo: number, hi: number): number;
}

export interface FarGround {
  /** Length of the road, metres. */
  length: number;
  /** The region at `d` (two regions share a road that joins them). */
  regionAt(d: number): Region;
  terrainAt(d: number): Terrain;
}

/** One of `rules`, the common ones more often. */
function pick(rules: readonly RegionScenery[], dice: FarDice): RegionScenery {
  let total = 0;
  for (const r of rules) total += Math.sqrt(r.perKm);
  let at = dice.next() * total;
  for (const r of rules) {
    at -= Math.sqrt(r.perKm);
    if (at <= 0) return r;
  }
  return rules[rules.length - 1];
}

/** A size for `rule`: within its own range, stretched by `spread` either way. */
function sizeOf(rule: RegionScenery, dice: FarDice, spread: number): number {
  const [s0, s1] = rule.scale ?? [0.8, 1.2];
  return (s0 + dice.next() * (s1 - s0)) * (1 - spread + dice.next() * 2 * spread);
}

/** Toward the middle more often than the edge: the sum of two throws, in [-1, 1]. */
const heap = (dice: FarDice) => dice.next() + dice.next() - 1;

/**
 * Plants the fields of one road. `add` gets each drawing (it turns away what would stand in
 * water); they come in no order.
 */
export function plantFarScenery(ground: FarGround, dice: FarDice, add: (p: Placed) => void): void {
  const put = (rule: RegionScenery, d: number, out: number, side: number, size: number) => {
    if (d < 0 || d > ground.length) return;
    add({ d, kind: rule.kind, size, lateral: side * Math.max(FAR_FROM_M, out), rich: true });
  };
  for (const side of [-1, 1])
    for (
      let d = dice.next() * STEP_M[1];
      d < ground.length;
      d += STEP_M[0] + dice.next() * (STEP_M[1] - STEP_M[0])
    ) {
      // Every throw is made whatever is planted: the fields further on do not change.
      const roll = dice.next();
      const out = FAR_FROM_M + 16 + dice.next() * (FAR_TO_M - FAR_FROM_M - 32);
      const terrain = ground.terrainAt(d);
      const region = ground.regionAt(d);
      const all = region.scenery.filter((r) => !r.lift && (!r.side || r.side === side));
      const high = terrain >= Terrain.Rock;
      const trees = high ? [] : all.filter((r) => TREES.has(r.kind));
      const low = all.filter((r) => (high ? STONE : LOW).has(r.kind));
      const homes = terrain === Terrain.Open ? all.filter((r) => HOMES.has(r.kind)) : [];
      const herds = high ? [] : all.filter((r) => HERDS.has(r.kind));
      const of = (kind: SpriteKind) => (high ? undefined : all.find((r) => r.kind === kind));
      const apple = of('apple');
      const hedge = of('hedge');
      const sights =
        terrain === Terrain.Open ? region.landmarks.filter((m) => SIGHTS.has(m.kind)) : [];
      const church = sights.find((m) => m.kind === 'church');
      const farmed = terrain === Terrain.Open && region.events.includes('tractor');
      // (birches stand in a row only where farms planted them, along a lane or a field's edge;
      // on a moor they grow in loose groves: a row of them there was a line of lollipops)
      const rows = trees.filter(
        (r) => IN_ROWS.has(r.kind) && (farmed || !WILD_IN_ROWS.has(r.kind)),
      );
      if (roll < 0.17) continue;
      if (roll < 0.23 && sights.length) {
        const sight = sights[dice.int(0, sights.length - 1)];
        add({
          d,
          kind: sight.kind,
          size: sight.scale ?? 1,
          lateral: side * (out + 30),
          rich: true,
        });
        continue;
      }
      if (roll < 0.3 && apple) {
        // An orchard: ranks of apple trees, all of an age.
        const size = sizeOf(apple, dice, 0.08);
        const ranks = dice.int(2, 3);
        for (let i = dice.int(3, 5) - 1; i >= 0; i--)
          for (let j = 0; j < ranks; j++)
            put(
              apple,
              d + i * 8.5 + heap(dice),
              out + j * 8.5 + heap(dice),
              side,
              size * (0.92 + dice.next() * 0.16),
            );
        continue;
      }
      if (roll < 0.36 && hedge) {
        // A hedge across the fields, stretch after stretch, a tree grown out of it here and there.
        const from = FAR_FROM_M + dice.next() * 40;
        for (let i = dice.int(3, 8) - 1; i >= 0; i--) {
          put(hedge, d, from + i * HEDGE_M * 0.94, side, 0.95 + dice.next() * 0.15);
          if (trees.length && dice.next() < 0.3) {
            const rule = pick(trees, dice);
            put(rule, d + 0.5, from + i * HEDGE_M, side, sizeOf(rule, dice, 0.2));
          }
        }
        continue;
      }
      if (roll < 0.5 && trees.length) {
        // A wood: one kind leads, another mixes in; saplings at the edge, the tall in the middle.
        const lead = pick(trees, dice);
        const other = pick(trees, dice);
        const along = 22 + dice.next() * 34;
        const across = 14 + dice.next() * 26;
        for (let i = dice.int(7, 16); i > 0; i--) {
          const u = heap(dice);
          const v = heap(dice);
          const rule = dice.next() < 0.3 ? other : lead;
          const size = sizeOf(rule, dice, 0.22) * (1.12 - 0.3 * Math.max(Math.abs(u), Math.abs(v)));
          put(rule, d + u * along, out + v * across, side, size);
        }
        for (let i = low.length ? dice.int(1, 3) : 0; i > 0; i--)
          put(pick(low, dice), d + heap(dice) * along * 1.3, out - across, side, 1);
      } else if (roll < 0.63 && rows.length) {
        // A row of one kind, all of a size: along a lane, or across the fields.
        const rule = pick(rows, dice);
        const size = sizeOf(rule, dice, 0.1);
        const step = 9 + dice.next() * 7;
        const across = dice.next() < 0.45;
        for (let i = dice.int(5, 10), k = 0; k < i; k++) {
          const s = size * (0.94 + dice.next() * 0.12);
          if (across) put(rule, d + heap(dice) * 1.5, FAR_FROM_M + 4 + k * step, side, s);
          else put(rule, d + k * step, out + heap(dice) * 1.5, side, s);
        }
      } else if (roll < 0.76 && homes.length) {
        // A hamlet, and the trees that grew around it.
        // Now and then a village: more roofs, gathered around the church.
        const village = church && dice.next() < 0.4;
        if (village)
          add({ d, kind: 'church', size: church.scale ?? 1, lateral: side * out, rich: true });
        for (let i = village ? dice.int(4, 7) : dice.int(2, 4); i > 0; i--)
          put(
            pick(homes, dice),
            d + heap(dice) * (village ? 34 : 22),
            out + heap(dice) * 16,
            side,
            0.9 + dice.next() * 0.2,
          );
        for (let i = trees.length ? dice.int(2, 5) : 0; i > 0; i--) {
          const rule = pick(trees, dice);
          put(rule, d + heap(dice) * 34, out + heap(dice) * 24, side, sizeOf(rule, dice, 0.2));
        }
      } else if (roll < 0.86 && herds.length) {
        // A herd keeps nearer the road, where it can be seen.
        const rule = pick(herds, dice);
        const near = FAR_FROM_M + dice.next() * 50;
        for (let i = dice.int(3, 7); i > 0; i--)
          put(rule, d + heap(dice) * 20, near + heap(dice) * 14, side, sizeOf(rule, dice, 0.12));
      } else {
        // A field with a few things in it: a lone tree, boulders, bales after the harvest.
        const some = low.length && (dice.next() < 0.6 || !trees.length) ? low : trees;
        if (farmed && dice.next() < 0.35)
          add({
            d,
            kind: 'tractor',
            size: 1,
            lateral: side * (FAR_FROM_M + dice.next() * 60),
            rich: true,
          });
        if (!some.length) continue;
        const rule = pick(some, dice);
        for (let i = dice.int(1, 5); i > 0; i--)
          put(rule, d + heap(dice) * 40, out + heap(dice) * 45, side, sizeOf(rule, dice, 0.25));
      }
    }
}
