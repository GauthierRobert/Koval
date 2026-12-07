import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
/**
 * Cookies kept across rides (localStorage) and the outfits they unlock for grandma.
 * Grandma wears everything unlocked; storage failures are ignored (private mode).
 */

export type OutfitId = 'flowerHelmet' | 'leopardCardigan' | 'goldenBike';

export interface Outfit {
  id: OutfitId;
  /** Lifetime cookies needed. */
  cookies: number;
  icon: UiIconName;
}

export const OUTFITS: readonly Outfit[] = [
  { id: 'flowerHelmet', cookies: 40, icon: 'sparkles' },
  { id: 'leopardCardigan', cookies: 120, icon: 'star' },
  { id: 'goldenBike', cookies: 250, icon: 'trophy' },
];

/** Cookies won by catching grandma in an attack. */
export const CATCH_BONUS = 5;

const KEY = 'koval.grandmaGame.cookies';

export function loadCookieTotal(): number {
  try {
    const n = Number(localStorage.getItem(KEY) ?? 0);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function saveCookieTotal(total: number): void {
  try {
    localStorage.setItem(KEY, String(Math.max(0, Math.floor(total))));
  } catch {
    // Storage unavailable: the jar just starts empty next time.
  }
}

export function unlockedOutfits(total: number): OutfitId[] {
  return OUTFITS.filter((o) => total >= o.cookies).map((o) => o.id);
}

/** Outfits unlocked by going from `before` to `after` cookies. */
export function newlyUnlocked(before: number, after: number): Outfit[] {
  return OUTFITS.filter((o) => before < o.cookies && after >= o.cookies);
}

/** Next outfit to earn, or null when grandma has them all. */
export function nextOutfit(total: number): Outfit | null {
  return OUTFITS.find((o) => total < o.cookies) ?? null;
}
