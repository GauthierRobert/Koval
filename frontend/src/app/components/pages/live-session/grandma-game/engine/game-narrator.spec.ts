import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';

describe('GameNarrator', () => {
  it('rotates mood quotes and switches immediately on mood change', () => {
    const n = new GameNarrator();
    n.update(0, 'cruising');
    const first = n.quoteKey;
    n.update(6, 'cruising');
    expect(n.quoteKey).not.toBe(first);
    n.update(6.1, 'boosting');
    expect(n.quoteKey).toBe('GRANDMA_GAME.QUOTE_BOOSTING_1');
  });

  it('lets events override quotes and shows a toast that expires', () => {
    const n = new GameNarrator();
    n.eventStarted({ id: 1, kind: 'iceCream', startedAt: 10, endsAt: 24 }, 10);
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.EVENT_ICE_CREAM');
    n.update(12, 'chasing');
    expect(n.quoteKey).toBe('GRANDMA_GAME.EVENT_QUOTE_ICE_CREAM');
    n.update(20, 'chasing');
    expect(n.toast).toBeNull();
    expect(n.quoteKey).toBe('GRANDMA_GAME.QUOTE_CHASING_1');
  });
});
