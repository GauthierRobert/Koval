import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';
import { quoteKeys } from './grandma-quotes';

describe('GameNarrator', () => {
  it('says a line for 5 s, keeps quiet for 15 s, then says the next one', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    const first = n.quoteKey;
    expect(quoteKeys('TOGETHER')).toContain(first);
    n.update(4.9, 'together');
    expect(n.quoteKey).toBe(first);
    n.update(5, 'together');
    expect(n.quoteKey).toBe('');
    n.update(19.9, 'together');
    expect(n.quoteKey).toBe('');
    n.update(20, 'together');
    expect(n.quoteKey).not.toBe('');
    expect(n.quoteKey).not.toBe(first);
  });

  it('lets a toast and her line go away during a pause, when ride time stands still', () => {
    const n = new GameNarrator();
    n.regrouped(100);
    n.update(100, 'together');
    expect(n.toast).not.toBeNull();
    expect(n.quoteKey).not.toBe('');
    // Paused at 100 s of ride for ten seconds of the clock on the wall.
    for (let waited = 0; waited < 10; waited += 0.5) {
      n.wait(0.5);
      n.update(100, 'together');
    }
    expect(n.toast).toBeNull();
    expect(n.quoteKey).toBe('');
  });

  it('leaves the attack to its banner: no toast saying the same', () => {
    const n = new GameNarrator();
    n.attackStarted(30);
    expect(n.toast).toBeNull();
    expect(quoteKeys('ATTACK')).toContain(n.quoteKey);
  });

  it('answers a mood change at once, even while quiet', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    n.update(8, 'together');
    expect(n.quoteKey).toBe('');
    n.update(8.1, 'boosting');
    expect(quoteKeys('BOOSTING')).toContain(n.quoteKey);
  });

  it('taunts the rider while she is up the road after an attack', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    n.attackStarted(30);
    expect(quoteKeys('ATTACK')).toContain(n.quoteKey);
    for (let t = 37; t < 100; t += 0.5) {
      n.update(t, 'together', 0, true);
      if (n.quoteKey) expect(quoteKeys('ATTACK')).toContain(n.quoteKey);
    }
    n.update(100, 'encouraging', 0, true);
    expect(quoteKeys('ENCOURAGING')).toContain(n.quoteKey);
    n.update(101, 'together', 0, true);
    expect(quoteKeys('ATTACK')).toContain(n.quoteKey);
  });

  it('keeps quiet for 15 s after an event line', () => {
    const n = new GameNarrator();
    n.update(0, 'together');
    n.regrouped(30);
    n.update(35, 'together');
    expect(n.quoteKey).toBe('');
    n.update(49.9, 'together');
    expect(n.quoteKey).toBe('');
    n.update(50, 'together');
    expect(n.quoteKey).not.toBe('');
  });

  it('mixes in cult movies, French comedy, other references and climbing talk', () => {
    const n = new GameNarrator();
    const said = new Set<string>();
    for (let t = 0; t < 20 * 30; t += 1) {
      n.update(t, 'together', 0.08);
      said.add(n.quoteKey);
    }
    const all = [...said];
    expect(all.some((k) => k.includes('QUOTE_MOVIE_'))).toBe(true);
    expect(all.some((k) => k.includes('QUOTE_REFERENCE_'))).toBe(true);
    expect(all.some((k) => k.includes('QUOTE_COMEDY_'))).toBe(true);
    expect(all.some((k) => k.includes('QUOTE_ROAST_'))).toBe(false); // no roast while on target
    expect(all.some((k) => k.includes('QUOTE_CLIMB_'))).toBe(true);
  });

  it('roasts the rider only when they fall below target', () => {
    const n = new GameNarrator();
    const said = new Set<string>();
    for (let t = 0; t < 20 * 30; t += 1) {
      n.update(t, 'waiting', 0);
      said.add(n.quoteKey);
    }
    expect([...said].some((k) => k.includes('QUOTE_ROAST_'))).toBe(true);
  });

  it('lets events override quotes and shows a toast that expires', () => {
    const n = new GameNarrator();
    n.eventStarted({ id: 1, kind: 'iceCream', startedAt: 10, endsAt: 24 }, 10);
    const line = n.quoteKey;
    expect(quoteKeys('EVENT_ICE_CREAM')).toContain(line);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.EVENT_ICE_CREAM');
    n.update(12, 'waiting');
    expect(n.quoteKey).toBe(line);
    n.update(20, 'waiting');
    expect(n.toast).toBeNull();
    expect(quoteKeys('WAITING')).toContain(n.quoteKey);
  });

  it('celebrates riding side by side again', () => {
    const n = new GameNarrator();
    n.regrouped(30);
    expect(quoteKeys('REGROUP')).toContain(n.quoteKey);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_REGROUPED');
  });

  it('names a famous climb at its foot, with its figures or the time to beat', () => {
    const famous = { name: 'Paterberg', length: '360 m', gradient: '12.6', steepest: '20' };
    const n = new GameNarrator();
    n.climbStarted(10, null, famous);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_FAMOUS_CLIMB');
    expect(n.toast?.params).toEqual(famous);
    expect(quoteKeys('FAMOUS_CLIMB')).toContain(n.quoteKey);
    n.climbStarted(400, '2:31', famous);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_FAMOUS_CLIMB_BEST');
    expect(n.toast?.params).toMatchObject({ name: 'Paterberg', best: '2:31' });
    // Any other climb keeps its plain toast.
    n.climbStarted(800, null);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_CLIMB_START');
  });

  describe('on a small screen, where her bubble and the toasts share the sky', () => {
    function narrator(): GameNarrator {
      const n = new GameNarrator();
      n.oneAtATime = () => true;
      return n;
    }

    it('holds her line until the toast it came with is gone, then says it in full', () => {
      const n = narrator();
      n.regrouped(100);
      n.update(100, 'together');
      expect(n.toast).not.toBeNull();
      expect(n.quoteKey).toBe('');
      n.update(104.4, 'together');
      expect(n.quoteKey).toBe('');
      n.update(104.5, 'together');
      expect(n.toast).toBeNull();
      const line = n.quoteKey;
      expect(quoteKeys('REGROUP')).toContain(line);
      // Her five seconds start when the toast leaves.
      n.update(109.4, 'together');
      expect(n.quoteKey).toBe(line);
      n.update(109.5, 'together');
      expect(n.quoteKey).toBe('');
    });

    it('steps her line aside for a toast and brings it back long enough to be read', () => {
      const n = narrator();
      n.update(0, 'together');
      const line = n.quoteKey;
      expect(line).not.toBe('');
      n.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', 4);
      expect(n.quoteKey).toBe('');
      n.update(8.4, 'together');
      expect(n.quoteKey).toBe('');
      n.update(8.5, 'together');
      expect(n.quoteKey).toBe(line);
      n.update(11.4, 'together');
      expect(n.quoteKey).toBe(line);
      n.update(11.6, 'together');
      expect(n.quoteKey).toBe('');
    });

    it('keeps her line waiting behind a second toast', () => {
      const n = narrator();
      n.regrouped(100);
      n.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', 102);
      n.update(104.6, 'together');
      expect(n.toast).not.toBeNull();
      expect(n.quoteKey).toBe('');
      n.update(106.5, 'together');
      expect(n.toast).toBeNull();
      expect(quoteKeys('REGROUP')).toContain(n.quoteKey);
      n.update(111.4, 'together');
      expect(n.quoteKey).not.toBe('');
    });

    it('never shows a line and a toast at the same time over a long ride', () => {
      const n = narrator();
      for (let t = 0; t < 600; t += 0.25) {
        if (t % 37 === 0) n.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', t);
        if (t % 53 === 0) n.regrouped(t);
        n.update(t, t % 90 < 45 ? 'together' : 'encouraging');
        expect(!!n.toast && n.quoteKey !== '').toBe(false);
      }
    });
  });

  it('shows her line and a toast together on a large screen', () => {
    const n = new GameNarrator();
    n.regrouped(100);
    n.update(100, 'together');
    expect(n.toast).not.toBeNull();
    expect(n.quoteKey).not.toBe('');
  });
});
