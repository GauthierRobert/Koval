import { describe, expect, it } from 'vitest';
import en from '../../../../../../../public/i18n/game/en.json';
import fr from '../../../../../../../public/i18n/game/fr.json';
import { RideProgress } from '../ride-progress';
import { BADGES, Career, emptyCareer, sanitizeCareer } from './career';
import { QUOTE_POOL_SIZES } from './grandma-quotes';
import { isWonder, WONDER_IDS, wonderKey, wonderPool } from './wonders';

describe('wonders', () => {
  it.each([en, fr])('all have a name, a page of the book and something she says', (locale) => {
    const keys = locale.GRANDMA_GAME as Record<string, string>;
    for (const id of WONDER_IDS) {
      expect(keys[`WONDER_${wonderKey(id)}_NAME`], id).toBeTruthy();
      expect(keys[`WONDER_${wonderKey(id)}_DESC`], id).toBeTruthy();
      expect(QUOTE_POOL_SIZES[wonderPool(id)], id).toBeGreaterThan(0);
    }
  });

  it('are noted once for good, and listed for each ride', () => {
    let saved: Career = emptyCareer();
    const store = {
      load: () => structuredClone(saved),
      save: (career: Career) => (saved = structuredClone(career)),
    };
    const progress = new RideProgress(store);
    progress.startRide('day');
    expect([progress.meet('whales'), progress.meet('whales')]).toEqual([true, false]);
    expect(saved.wonders).toEqual(['whales']);

    const next = new RideProgress(store);
    next.startRide('day');
    expect(next.meet('whales')).toBe(false);
    expect(next.meet('folk')).toBe(true);
    expect(saved.wonders).toEqual(['whales', 'folk']);
  });

  it('are read back without what is not one, and all of them win a badge', () => {
    expect(isWonder('unicorn')).toBe(false);
    const career = sanitizeCareer({ wonders: ['airship', 'unicorn', 'airship', 4] });
    expect(career.wonders).toEqual(['airship']);
    const badge = BADGES.find((b) => b.id === 'dreamer')!;
    expect(badge.progress(career, [])).toBeLessThan(1);
    expect(badge.progress({ ...career, wonders: [...WONDER_IDS] }, [])).toBe(1);
  });
});
