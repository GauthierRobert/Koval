import { GrandmaMood } from './grandma-race';

/**
 * Grandma's lines, as i18n keys `GRANDMA_GAME.QUOTE_<POOL>_<n>` (1-based).
 * The counts must match en.json / fr.json: `grandma-quotes.spec.ts` checks both files.
 */
export const QUOTE_POOL_SIZES = {
  TOGETHER: 53,
  ENCOURAGING: 37,
  WAITING: 37,
  BOOSTING: 32,
  CLIMB: 30,
  DESCENT: 23,
  MOVIE: 50,
  /** Friendly roasts: only when the rider is below target, never while they are on it. */
  ROAST: 40,
} as const;

export type QuotePool = keyof typeof QUOTE_POOL_SIZES;

export const quoteKeys = (pool: QuotePool): string[] =>
  Array.from({ length: QUOTE_POOL_SIZES[pool] }, (_, i) => `GRANDMA_GAME.QUOTE_${pool}_${i + 1}`);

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

/**
 * Draws quotes without repeating one before the whole pool has been said
 * (a shuffled bag per pool), so a long session stays fresh.
 */
export class QuoteBag {
  private readonly bags = new Map<QuotePool, string[]>();
  private last = '';

  constructor(private readonly random: () => number = Math.random) {}

  draw(pool: QuotePool): string {
    let bag = this.bags.get(pool);
    if (!bag || bag.length === 0) {
      bag = this.shuffle(quoteKeys(pool));
      // Never say the same line twice in a row across a refill.
      if (bag.length > 1 && bag[bag.length - 1] === this.last) bag.unshift(bag.pop()!);
      this.bags.set(pool, bag);
    }
    this.last = bag.pop()!;
    return this.last;
  }

  private shuffle(keys: string[]): string[] {
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }
    return keys;
  }
}
