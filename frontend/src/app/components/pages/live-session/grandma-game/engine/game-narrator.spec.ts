import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';
import { quoteKeys } from './grandma-quotes';
import { situationsOf } from './quote-situations';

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
    // A taunt of hers, or a film line about attacking: never her side-by-side chatter.
    const taunt = (key: string) =>
      quoteKeys('ATTACK').includes(key) || situationsOf(key).includes('attack');
    for (let t = 37; t < 100; t += 0.5) {
      n.update(t, 'together', 0, true);
      if (n.quoteKey) expect(taunt(n.quoteKey), n.quoteKey).toBe(true);
    }
    // Dropping off the pace gets her usual answer, once the taunt on screen has been read.
    let answered = 100;
    while (!quoteKeys('ENCOURAGING').includes(n.quoteKey) && answered < 130)
      n.update((answered += 0.5), 'encouraging', 0, true);
    expect(answered).toBeLessThan(121);
    // Back on the pace: a taunt again, not at once (she does not answer every wobble).
    let taunted = answered;
    while (!taunt(n.quoteKey) && taunted < 160) n.update((taunted += 0.5), 'together', 0, true);
    expect(taunted - answered).toBeGreaterThanOrEqual(5);
    expect(taunted - answered).toBeLessThan(14);
  });

  it('does not answer every wobble of a rider yo-yoing around the target', () => {
    const n = new GameNarrator();
    const lines: { key: string; at: number }[] = [];
    let last = '';
    for (let t = 0; t < 600; t += 0.25) {
      // On target, then just under it, every other second.
      n.update(t, Math.floor(t / 2) % 2 ? 'together' : 'encouraging');
      if (n.quoteKey && n.quoteKey !== last) lines.push({ key: n.quoteKey, at: t });
      last = n.quoteKey;
    }
    // One line every 12 s at most, where each wobble used to get its own (150 of them).
    expect(lines.length).toBeLessThanOrEqual(51);
    expect(lines.length).toBeGreaterThan(25);
    for (let i = 1; i < lines.length; i++)
      expect(lines[i].at - lines[i - 1].at).toBeGreaterThanOrEqual(5);
  });

  it('gives a long line the time to be read', () => {
    const n = new GameNarrator();
    n.textOf = () => 'x'.repeat(105);
    n.update(0, 'together');
    const key = n.quoteKey;
    n.update(8.9, 'together');
    expect(n.quoteKey).toBe(key);
    n.update(9.1, 'together');
    expect(n.quoteKey).toBe('');
    // A short one keeps its five seconds.
    n.textOf = () => 'Allez !';
    n.update(30, 'together');
    n.update(34.9, 'together');
    expect(n.quoteKey).not.toBe('');
    n.update(35.1, 'together');
    expect(n.quoteKey).toBe('');
  });

  it('lets a toast be seen before the next one takes its place', () => {
    const n = new GameNarrator();
    n.notice('camera', 'A', 10);
    n.notice('camera', 'B', 10.5);
    n.notice('camera', 'C', 11);
    expect(n.toast?.titleKey).toBe('A');
    n.update(12.4, 'together');
    expect(n.toast?.titleKey).toBe('A');
    n.update(12.5, 'together');
    expect(n.toast?.titleKey).toBe('B');
    n.update(14.9, 'together');
    expect(n.toast?.titleKey).toBe('B');
    n.update(15, 'together');
    expect(n.toast?.titleKey).toBe('C');
    n.update(19.6, 'together');
    expect(n.toast).toBeNull();
    // On its own, a toast shows at once.
    n.notice('camera', 'D', 30);
    expect(n.toast?.titleKey).toBe('D');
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

  it('names a cobbled sector by its stars, and times it as a sector', () => {
    const sector = { name: 'Arenberg', length: '2.3 km', gradient: '0.1', steepest: '1', stars: 5 };
    const n = new GameNarrator();
    n.climbStarted(10, null, sector);
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_FAMOUS_SECTOR');
    expect(n.toast?.params).toMatchObject({ name: 'Arenberg', length: '2.3 km', stars: 5 });
    // She talks about the cobbles, not about a hill that is not there.
    expect(quoteKeys('FAMOUS_PAVE')).toContain(n.quoteKey);
    n.climbFinished(300, false, '4:50', null, 'SECTOR');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_SECTOR_FIRST');
    n.climbFinished(900, true, '4:40', '0:10', 'SECTOR');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_SECTOR_RECORD');
    // A record there gets a word about the stones, never the praise of a climber.
    expect(quoteKeys('SECTOR_RECORD')).toContain(n.quoteKey);
    const hill = new GameNarrator();
    hill.climbFinished(900, true, '4:40', '0:10');
    expect(quoteKeys('CLIMB_RECORD')).toContain(hill.quoteKey);
    n.climbFinished(1500, false, '4:55', '0:15', 'SECTOR');
    expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_SECTOR_SLOWER');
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
      // Half a second too early to replace the first one: it takes its place at 102.5.
      n.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', 102);
      n.update(102.5, 'together');
      n.update(104.6, 'together');
      expect(n.toast?.titleKey).toBe('GRANDMA_GAME.TOAST_PHOTO');
      expect(n.quoteKey).toBe('');
      n.update(107.1, 'together');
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
