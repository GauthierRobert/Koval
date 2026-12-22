import { GrandmaMood } from './grandma-race';
import type { EventKind } from './race-events';
import { readGameItem, writeGameItem } from '../game-storage';

/**
 * Grandma's lines, as i18n keys `GRANDMA_GAME.QUOTE_<POOL>_<n>` (1-based).
 * The counts must match en.json / fr.json: `grandma-quotes.spec.ts` checks both files.
 * Every moment she reacts to has its own pool, so even the welcome or a cow crossing
 * rarely sounds the same twice; `QuoteBag` also remembers what was said across rides.
 */
export const QUOTE_POOL_SIZES = {
  TOGETHER: 200,
  ENCOURAGING: 150,
  WAITING: 150,
  BOOSTING: 116,
  CLIMB: 140,
  DESCENT: 100,
  MOVIE: 330,
  /** Songs, TV, sayings, cycling lore: the other pop-culture lines. */
  REFERENCE: 150,
  /** French cult comedy (Kaamelott, OSS 117, Les Visiteurs...), adapted for English players. */
  COMEDY: 150,
  /** Friendly roasts: only when the rider is below target, never while they are on it. */
  ROAST: 284,
  WELCOME: 30,
  REGROUP: 24,
  ATTACK: 32,
  ATTACK_CAUGHT: 28,
  ATTACK_ESCAPED: 28,
  OUTFIT: 24,
  /** A new best time up a climb. */
  CLIMB_RECORD: 12,
  /** The foot of a famous climb of the Monuments. */
  FAMOUS_CLIMB: 12,
  /** The first cobbles of a five-star sector of Paris-Roubaix. */
  FAMOUS_PAVE: 8,
  /** A new best time over one of those sectors: no hill, so none of the climbers' praise. */
  SECTOR_RECORD: 6,
  /** You just passed the ghost of your best ride. */
  GHOST: 12,
  /** Grinding a big gear: she asks for more leg speed. */
  LOW_CADENCE: 12,
  /** A workout block starts: what kind of effort it is (one pool per `StageKind`). */
  STAGE_VILLAGE: 4,
  STAGE_FLAT: 4,
  STAGE_ROLLING: 4,
  STAGE_CLIMB: 4,
  STAGE_COL: 4,
  STAGE_WALL: 4,
  STAGE_RAMP: 4,
  STAGE_SPRINT: 4,
  STAGE_DESCENT: 4,
  STAGE_HOME: 4,
  /** The finish line of the workout is crossed. */
  FINISH: 8,
  /** The ride comes back where it was after a reload. */
  RESUMED: 4,
  /** A wonder of the road comes in sight (one pool per `WonderId`). */
  WONDER_ISLES: 3,
  WONDER_COLOSSUS: 3,
  WONDER_AIRSHIP: 3,
  WONDER_WHALES: 3,
  WONDER_FOLK: 3,
  WONDER_GREAT_TREE: 3,
  WONDER_LANTERN_FISH: 3,
  WONDER_MOON_HARE: 3,
  EVENT_COWS: 10,
  EVENT_SHEEP: 10,
  EVENT_GEESE: 10,
  EVENT_ICE_CREAM: 10,
  EVENT_SELFIE: 10,
  EVENT_CAT: 10,
  EVENT_PUNCTURE: 10,
  EVENT_SEAGULL: 10,
  EVENT_TRACTOR: 10,
  EVENT_TAILWIND: 10,
  EVENT_HEADWIND: 10,
  EVENT_RAIN: 10,
  EVENT_BALLOON: 10,
  EVENT_MARMOTS: 10,
  EVENT_SPECTATORS: 10,
  EVENT_PENGUINS: 8,
  EVENT_FISH: 8,
  EVENT_ELEPHANTS: 8,
  EVENT_CAMELS: 8,
  EVENT_HIGHLAND_COWS: 8,
} as const;

export type QuotePool = keyof typeof QUOTE_POOL_SIZES;

export const quoteKeys = (pool: QuotePool): string[] =>
  Array.from({ length: QUOTE_POOL_SIZES[pool] }, (_, i) => `GRANDMA_GAME.QUOTE_${pool}_${i + 1}`);

/** `iceCream` → `ICE_CREAM`, the suffix of its toast and quote keys. */
export const eventKey = (kind: EventKind): string =>
  kind.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

export const eventPool = (kind: EventKind): QuotePool => `EVENT_${eventKey(kind)}` as QuotePool;

export const MOOD_POOLS: Record<GrandmaMood, QuotePool> = {
  together: 'TOGETHER',
  encouraging: 'ENCOURAGING',
  waiting: 'WAITING',
  boosting: 'BOOSTING',
};

/** Moods where she teases the rider about their (lack of) watts. */
export const ROAST_MOODS: ReadonlySet<GrandmaMood> = new Set(['encouraging', 'waiting']);

/** Pool for the road under the wheels, when it matters more than the mood. */
export function terrainPool(gradient: number): QuotePool | null {
  if (gradient > 0.045) return 'CLIMB';
  if (gradient < -0.04) return 'DESCENT';
  return null;
}

/** Where the bags are kept between rides (line numbers still to say, per pool). */
export interface QuoteMemory {
  load(): Partial<Record<QuotePool, number[]>>;
  save(bags: Partial<Record<QuotePool, number[]>>): void;
}

/**
 * Draws quotes without repeating one before the whole pool has been said
 * (a shuffled bag per pool). With a `memory`, the bags carry over to the next ride: her
 * chatter (some 1,700 lines) goes round once in about ten hours of riding. The small pools
 * of a moment (a cow crossing, an attack) come round sooner: every hour or two.
 */
export class QuoteBag {
  /** Line numbers (1-based) left to say, per pool; the next one is at the end. */
  private readonly bags = new Map<QuotePool, number[]>();
  private last = '';

  constructor(
    private readonly random: () => number = Math.random,
    private readonly memory?: QuoteMemory,
  ) {
    const saved = memory?.load() ?? {};
    for (const pool of Object.keys(saved) as QuotePool[]) {
      const size = QUOTE_POOL_SIZES[pool];
      const left = saved[pool];
      // Pools that grew or shrank since: keep the lines that still exist, add the new ones.
      if (!size || !Array.isArray(left)) continue;
      const valid = left.filter((n) => Number.isInteger(n) && n >= 1 && n <= size);
      this.bags.set(pool, valid);
    }
  }

  /**
   * The next line of `pool`. With `fits`, the next one that suits the moment: a line that
   * does not stays in the bag for a day when it does.
   */
  draw(pool: QuotePool, fits?: (quoteKey: string) => boolean): string {
    let bag = this.bags.get(pool);
    let at = bag ? this.find(pool, bag, fits) : -1;
    if (!bag || at < 0) {
      // Nothing left to say, or nothing left that suits: the pool starts over.
      bag = this.refill(pool);
      at = Math.max(0, this.find(pool, bag, fits));
    }
    return this.take(pool, bag, at);
  }

  /** A line of `pool` among those `wanted` that are still to be said; null when none is. */
  drawOnly(pool: QuotePool, wanted: (quoteKey: string) => boolean): string | null {
    const bag = this.bags.get(pool) ?? this.refill(pool);
    const at = this.find(pool, bag, wanted);
    return at < 0 ? null : this.take(pool, bag, at);
  }

  /** Where the next line to say is in the bag (its end comes first); -1: none. */
  private find(pool: QuotePool, bag: number[], fits?: (quoteKey: string) => boolean): number {
    let at = bag.length - 1;
    if (fits) while (at >= 0 && !fits(this.keyOf(pool, bag[at]))) at--;
    return at;
  }

  private take(pool: QuotePool, bag: number[], at: number): string {
    this.last = this.keyOf(pool, bag.splice(at, 1)[0]);
    this.memory?.save(Object.fromEntries(this.bags));
    return this.last;
  }

  private refill(pool: QuotePool): number[] {
    const bag = this.shuffle(Array.from({ length: QUOTE_POOL_SIZES[pool] }, (_, i) => i + 1));
    // Never say the same line twice in a row across a refill.
    if (bag.length > 1 && this.keyOf(pool, bag[bag.length - 1]) === this.last)
      bag.unshift(bag.pop()!);
    this.bags.set(pool, bag);
    return bag;
  }

  private keyOf(pool: QuotePool, n: number): string {
    return `GRANDMA_GAME.QUOTE_${pool}_${n}`;
  }

  private shuffle(items: number[]): number[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
}

const MEMORY_KEY = 'koval.grandmaGame.quotes';

/** Bags kept in localStorage (failures ignored: then every ride starts fresh). */
export function localQuoteMemory(): QuoteMemory {
  return {
    load: () => {
      try {
        const raw = JSON.parse(readGameItem(MEMORY_KEY) ?? '{}');
        return raw && typeof raw === 'object' ? raw : {};
      } catch {
        return {};
      }
    },
    save: (bags) => writeGameItem(MEMORY_KEY, JSON.stringify(bags)),
  };
}
