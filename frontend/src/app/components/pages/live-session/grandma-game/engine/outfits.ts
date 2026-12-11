import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
/**
 * The outfits grandma earns as the kilometres ridden with her add up (all rides). She wears
 * everything unlocked.
 */

export type OutfitId = 'flowerHelmet' | 'leopardCardigan' | 'goldenBike';

export interface Outfit {
  id: OutfitId;
  /** Career kilometres needed. */
  km: number;
  icon: UiIconName;
}

export const OUTFITS: readonly Outfit[] = [
  { id: 'flowerHelmet', km: 25, icon: 'sparkles' },
  { id: 'leopardCardigan', km: 100, icon: 'star' },
  { id: 'goldenBike', km: 250, icon: 'trophy' },
];

export function unlockedOutfits(km: number): OutfitId[] {
  return OUTFITS.filter((o) => km >= o.km).map((o) => o.id);
}

/** Outfits unlocked by going from `before` to `after` kilometres. */
export function newlyUnlocked(before: number, after: number): Outfit[] {
  return OUTFITS.filter((o) => before < o.km && after >= o.km);
}
