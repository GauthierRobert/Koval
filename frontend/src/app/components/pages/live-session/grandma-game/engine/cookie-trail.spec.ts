import { describe, expect, it } from 'vitest';
import { CookieTrail } from './cookie-trail';
import { newlyUnlocked, nextOutfit, OUTFITS, unlockedOutfits } from './cookie-jar';

function ride(trail: CookieTrail, metres: number, zone: 'zone' | 'low') {
  let collected = 0;
  let snatched = 0;
  for (let d = 0, t = 0; d < metres; d += 1, t += 0.15) {
    const u = trail.update(t, d, zone, true);
    collected += u.collected;
    snatched += u.snatched;
  }
  return { collected, snatched };
}

describe('CookieTrail', () => {
  it('lays cookies ahead and gives them to a rider on target', () => {
    const trail = new CookieTrail(7);
    const r = ride(trail, 3000, 'zone');
    expect(r.collected).toBeGreaterThan(10);
    expect(r.snatched).toBe(0);
    expect(trail.cookies.every((c) => c.state === 'ahead' || c.at <= 3000)).toBe(true);
  });

  it('lets grandma snatch them when the rider fades', () => {
    const trail = new CookieTrail(7);
    const r = ride(trail, 3000, 'low');
    expect(r.collected).toBe(0);
    expect(r.snatched).toBeGreaterThan(10);
  });

  it('adds catch bonuses to the ride total', () => {
    const trail = new CookieTrail(1);
    trail.award(5);
    expect(trail.collected).toBe(5);
  });
});

describe('cookie jar outfits', () => {
  it('unlocks outfits by lifetime cookies', () => {
    expect(unlockedOutfits(0)).toEqual([]);
    expect(unlockedOutfits(OUTFITS[0].cookies)).toEqual([OUTFITS[0].id]);
    expect(newlyUnlocked(OUTFITS[0].cookies - 1, OUTFITS[1].cookies).map((o) => o.id)).toEqual([
      OUTFITS[0].id,
      OUTFITS[1].id,
    ]);
    expect(nextOutfit(0)?.id).toBe(OUTFITS[0].id);
    expect(nextOutfit(10_000)).toBeNull();
  });
});
