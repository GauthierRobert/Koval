import type { QuotePool } from './grandma-quotes';

/**
 * The wonders of grandma's world (drawn by the 3D ride, /godot/live/wonders.gd): never
 * announced, each noted in the rider's book the first time it is met. Ids are stored: add
 * some, never rename one.
 */
export const WONDER_IDS = [
  'isles',
  'folk',
  'greatTree',
  'colossus',
  'airship',
  'whales',
  'lanternFish',
  'moonHare',
] as const;

export type WonderId = (typeof WONDER_IDS)[number];

export function isWonder(id: unknown): id is WonderId {
  return WONDER_IDS.includes(id as WonderId);
}

/** `greatTree` → `GREAT_TREE`, for its name, its page of the book and her lines about it. */
export const wonderKey = (id: WonderId): string =>
  id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

export const wonderPool = (id: WonderId): QuotePool => `WONDER_${wonderKey(id)}` as QuotePool;
