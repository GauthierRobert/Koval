import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';
import { quoteKeys } from './grandma-quotes';

describe('GameNarrator', () => {
  it('rotates quotes and switches to the new mood pool immediately', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    const first = n.quoteKey;
    expect(quoteKeys('TOGETHER')).toContain(first);
    n.update(8, 'together');
    expect(n.quoteKey).not.toBe(first);
    n.update(8.1, 'boosting');
    expect(quoteKeys('BOOSTING')).toContain(n.quoteKey);
  });

  it('mixes in cult movie lines and climbing talk', () => {
    const n = new GameNarrator();
    const said = new Set<string>();
    for (let t = 0; t < 7 * 30; t += 1) {
      n.update(t, 'together', 0.08);
      said.add(n.quoteKey);
    }
    const all = [...said];
    expect(all.some((k) => k.includes('QUOTE_MOVIE_'))).toBe(true);
    expect(all.some((k) => k.includes('QUOTE_ROAST_'))).toBe(false); // no roast while on target
    expect(all.some((k) => k.includes('QUOTE_CLIMB_'))).toBe(true);
  });

  it('roasts the rider only when they fall below target', () => {
    const n = new GameNarrator();
    const said = new Set<string>();
    for (let t = 0; t < 7 * 30; t += 1) {
      n.update(t, 'waiting', 0);
      said.add(n.quoteKey);
    }
    expect([...said].some((k) => k.includes('QUOTE_ROAST_'))).toBe(true);
  });

  it('lets events override quotes and shows a toast that expires', () => {
    const n = new GameNarrator();
    n.eventStarted({ id: 1, kind: 'iceCream', startedAt: 10, endsAt: 24 }, 10);
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.EVENT_ICE_CREAM');
    n.update(12, 'waiting');
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    n.update(20, 'waiting');
    expect(n.toast).toBeNull();
    expect(quoteKeys('WAITING')).toContain(n.quoteKey);
  });

  it('celebrates riding side by side again', () => {
    const n = new GameNarrator();
    n.regrouped(30);
    expect(n.quoteKey).toBe('GRANDMA_GAME.QUOTE_REGROUP');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_REGROUPED');
  });
});
