import { GrandmaMood } from './grandma-race';
import type { EventKind } from './race-events';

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
  BOOSTING: 110,
  CLIMB: 140,
  DESCENT: 100,
  MOVIE: 330,
  /** Songs, TV, sayings, cycling lore: the other pop-culture lines. */
  REFERENCE: 150,
  /** French cult comedy (Kaamelott, OSS 117, Les Visiteurs...), adapted for English players. */
  COMEDY: 150,
  /** Friendly roasts: only when the rider is below target, never while they are on it. */
  ROAST: 280,
  WELCOME: 24,
  REGROUP: 24,
  LAP: 24,
  FINISH_LINE: 24,
  INTERVAL: 24,
  ATTACK: 24,
  ATTACK_CAUGHT: 24,
  ATTACK_ESCAPED: 24,
  COOKIE_SNATCHED: 24,
  OUTFIT: 24,
  /** The on-target streak just made cookies worth more. */
  STREAK: 12,
  /** A new best time up a climb. */
  CLIMB_RECORD: 12,
  /** You just passed the ghost of your best ride. */
  GHOST: 12,
  /** Grinding a big gear: she asks for more leg speed. */
  LOW_CADENCE: 12,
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
 * (a shuffled bag per pool). With a `memory`, the bags carry over to the next ride, so
 * a rider hears all 2,150 lines before any comes back (one line every 20 s: about 12 hours).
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

  draw(pool: QuotePool): string {
    let bag = this.bags.get(pool);
    if (!bag || bag.length === 0) {
      bag = this.shuffle(Array.from({ length: QUOTE_POOL_SIZES[pool] }, (_, i) => i + 1));
      // Never say the same line twice in a row across a refill.
      if (bag.length > 1 && this.keyOf(pool, bag[bag.length - 1]) === this.last)
        bag.unshift(bag.pop()!);
      this.bags.set(pool, bag);
    }
    this.last = this.keyOf(pool, bag.pop()!);
    this.memory?.save(Object.fromEntries(this.bags));
    return this.last;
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
        const raw = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? '{}');
        return raw && typeof raw === 'object' ? raw : {};
      } catch {
        return {};
      }
    },
    save: (bags) => {
      try {
        localStorage.setItem(MEMORY_KEY, JSON.stringify(bags));
      } catch {
        // Private mode or storage full.
      }
    },
  };
}
