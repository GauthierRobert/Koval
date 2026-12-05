import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';
import { quoteKeys } from './grandma-quotes';

/** Runs the narrator second by second and returns every line she started saying. */
function ride(
  n: GameNarrator,
  from: number,
  to: number,
  mood: Parameters<GameNarrator['update']>[1],
  gradient = 0,
): string[] {
  const lines: string[] = [];
  let previous: string | null = n.quoteKey;
  for (let t = from; t < to; t += 1) {
    n.update(t, mood, gradient);
    if (n.quoteKey && n.quoteKey !== previous) lines.push(n.quoteKey);
    previous = n.quoteKey;
  }
  return lines;
}

describe('GameNarrator', () => {
  it('says a line, then goes quiet for a while', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    expect(quoteKeys('TOGETHER')).toContain(n.quoteKey);
    n.update(8, 'together');
    expect(n.quoteKey).toBeNull();
    n.update(30, 'together');
    expect(n.quoteKey).toBeNull();
  });

  it('talks only a few times in ten minutes', () => {
    const n = new GameNarrator();
    const lines = ride(n, 0, 600, 'together');
    expect(lines.length).toBeGreaterThanOrEqual(8);
    expect(lines.length).toBeLessThanOrEqual(14);
  });

  it('reacts to a change of mood, but not right after another line', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    n.update(10, 'boosting');
    expect(n.quoteKey).toBeNull();
    n.update(26, 'boosting');
    expect(quoteKeys('BOOSTING')).toContain(n.quoteKey);
  });

  it('mixes in cult movie lines and climbing talk', () => {
    const n = new GameNarrator();
    const all = ride(n, 0, 46 * 30, 'together', 0.08);
    expect(all.some((k) => k.includes('QUOTE_MOVIE_'))).toBe(true);
    expect(all.some((k) => k.includes('QUOTE_ROAST_'))).toBe(false); // no roast while on target
    expect(all.some((k) => k.includes('QUOTE_CLIMB_'))).toBe(true);
  });

  it('roasts the rider only when they fall below target', () => {
    const n = new GameNarrator();
    const all = ride(n, 0, 46 * 30, 'waiting');
    expect(all.some((k) => k.includes('QUOTE_ROAST_'))).toBe(true);
  });

  it('lets events speak right away and shows a toast that expires', () => {
    const n = new GameNarrator();
    n.welcome(0);
    n.eventStarted({ id: 1, kind: 'iceCream', startedAt: 3, endsAt: 24 }, 3);
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.EVENT_ICE_CREAM');
    n.update(5, 'waiting');
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    n.update(10, 'waiting');
    expect(n.toast).toBeNull();
    expect(n.quoteKey).toBeNull();
  });

  it('celebrates riding side by side again, unless she just spoke', () => {
    const n = new GameNarrator();
    n.regrouped(30);
    expect(n.quoteKey).toBe('GRANDMA_GAME.QUOTE_REGROUP');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_REGROUPED');

    const quiet = new GameNarrator();
    quiet.welcome(0);
    quiet.update(7, 'together');
    quiet.regrouped(10);
    expect(quiet.quoteKey).toBeNull();
    expect(quiet.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_REGROUPED');
  });
});
