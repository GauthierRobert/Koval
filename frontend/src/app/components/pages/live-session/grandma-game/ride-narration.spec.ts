import { describe, expect, it, vi } from 'vitest';
import type { GameAudio } from './audio/game-audio';
import { GameNarrator } from './engine/game-narrator';
import { GameSession } from './engine/game-session';
import { FINISH_BEAT_S, rideStage, type RideStage } from './engine/workout-stage';
import type { Moment } from './engine/quote-situations';
import { SITUATION_LINES } from './engine/quote-situations';
import { paintOf, RideNarration } from './ride-narration';

const BLOCKS = [
  { type: 'WARMUP', durationSeconds: 60 },
  { type: 'COOLDOWN', durationSeconds: 60 },
];

/** A sound desk that only counts what it is asked to play. */
function quietAudio() {
  const played: string[] = [];
  const audio = new Proxy(
    {},
    { get: (_, name: string) => () => played.push(name) },
  ) as unknown as GameAudio;
  return { audio, played };
}

/** Rides `seconds` of a two-minute workout from `from`, the workout counting whole seconds. */
function ride(from: number, seconds: number, extend: (t: number) => number = () => 0) {
  const { audio, played } = quietAudio();
  const narrator = new GameNarrator(() => 0.5);
  const narration = new RideNarration(narrator, audio);
  const session = new GameSession({ node: 'P1', road: null }, 70, undefined, 4);
  const said: { t: number; toast: string | null; quote: string; ahead: number | null }[] = [];
  for (let t = from; t < from + seconds; t += 0.05) {
    const tick = session.advance(0.05, { powerW: 180, targetW: 180, paused: false });
    const whole = Math.floor(t);
    const index = whole < 60 ? 0 : 1;
    const stage = rideStage(BLOCKS, index, (index + 1) * 60 - whole + extend(t));
    narration.react(tick, session, 85, 0, stage);
    const banner = narration.banner(stage, tick.race, (key) => key);
    said.push({
      t,
      toast: narrator.toast?.titleKey ?? null,
      quote: narrator.quoteKey,
      ahead: banner?.ahead ?? null,
    });
  }
  return { said, played };
}

describe('RideNarration: the finish line', () => {
  it('is crossed before the workout ends, with a fanfare, a toast and a word from grandma', () => {
    // Thirty-five seconds of riding: too short for a cow to cross and talk over the finish.
    const { said, played } = ride(85, 35);
    const toast = 'GRANDMA_GAME.TOAST_FINISH';
    const first = said.find((s) => s.toast === toast)!;
    // The line comes nearer, is reached, and only then is the finish told.
    const before = said.filter((s) => s.t < first.t && s.ahead !== null);
    expect(before.length).toBeGreaterThan(100);
    expect(before.at(-1)!.ahead).toBeLessThan(1);
    // Steadily (the rider is up to speed by then): never a second standing still, then a jump.
    const steady = before.filter((s) => s.t > 105);
    for (let i = 1; i < steady.length; i++) {
      expect(steady[i].ahead!).toBeLessThan(steady[i - 1].ahead!);
      expect(steady[i - 1].ahead! - steady[i].ahead!).toBeLessThan(1);
    }
    expect(120 - first.t).toBeGreaterThan(FINISH_BEAT_S - 1.1);
    expect(120 - first.t).toBeLessThanOrEqual(FINISH_BEAT_S + 0.05);
    expect(first.quote).toMatch(/QUOTE_FINISH_\d+$/);
    // Behind the rider from then on, and told once: the toast and her line stay to the end.
    const after = said.filter((s) => s.t >= first.t);
    expect(after.every((s) => (s.ahead ?? 0) === 0)).toBe(true);
    expect(after.at(-1)!.ahead).toBeNull();
    expect(after.filter((s) => s.t < first.t + 4).every((s) => s.toast === toast)).toBe(true);
    expect(after.every((s) => /QUOTE_FINISH_/.test(s.quote))).toBe(true);
    expect(played.filter((p) => p === 'fanfare')).toHaveLength(1);
  });

  it('says nothing of a finish in the middle of the workout', () => {
    const { said, played } = ride(0, 100);
    expect(said.some((s) => s.toast === 'GRANDMA_GAME.TOAST_FINISH')).toBe(false);
    expect(played).not.toContain('fanfare');
    // The banner of the first block closes it, to the metre.
    const closing = said.filter((s) => s.t < 60 && s.ahead !== null);
    expect(closing.at(-1)!.ahead).toBeLessThan(1);
  });

  it('puts another line up the road when the last block is made longer after it', () => {
    // A minute is added three seconds from the end.
    const { said, played } = ride(100, 80, (t) => (t >= 117 ? 60 : 0));
    expect(played.filter((p) => p === 'fanfare')).toHaveLength(2);
    expect(said.find((s) => s.t > 130 && s.ahead !== null)).toBeDefined();
  });
});

describe('RideNarration: what is around', () => {
  /** Rides a workout of one easy minute then `last` seconds, from `from`, and keeps what grandma is told. */
  function around(node: string, ambiance: string, from = 0, seconds = 10, last = 60) {
    const blocks = [
      { type: 'WARMUP', durationSeconds: 60 },
      { type: 'COOLDOWN', durationSeconds: last },
    ];
    const narrator = new GameNarrator(() => 0.5);
    const told = vi.spyOn(narrator, 'update');
    const narration = new RideNarration(narrator, quietAudio().audio);
    const session = new GameSession({ node, road: null }, 70, undefined, 4);
    narration.welcome(null, ambiance, session);
    const atWelcome = { ...narrator.around };
    const quotes: { t: number; quote: string; finish: boolean }[] = [];
    for (let t = from; t < from + seconds; t += 0.05) {
      const tick = session.advance(0.05, { powerW: 180, targetW: 180, paused: false });
      const index = t < 60 ? 0 : 1;
      const stage = rideStage(blocks, index, (index ? 60 + last : 60) - Math.floor(t));
      narration.react(tick, session, 85, 0, stage);
      const moment = told.mock.calls.at(-1)![4] as Partial<Moment>;
      quotes.push({ t, quote: narrator.quoteKey, finish: !!moment.finish });
    }
    return { atWelcome, last: told.mock.calls.at(-1)![4] as Partial<Moment>, quotes };
  }

  it('tells grandma the country, the light and the weather of the ride', () => {
    const polder = around('P1', 'morning');
    expect(polder.last).toMatchObject({
      polder: true,
      windmill: true,
      sky: true,
      sea: false,
      alps: false,
      sun: true,
      morning: true,
      evening: false,
      rain: false,
      wind: false,
      finish: false,
    });
    // Known from the first word on: the welcome is drawn for the place too.
    expect(polder.atWelcome).toMatchObject({ polder: true, sky: true, morning: true });
    expect(around('P1', 'dusk').last).toMatchObject({ sun: false, morning: false, evening: true });
    expect(around('P1', 'golden').last).toMatchObject({ sun: true, evening: true });
  });

  it('has no sky, sun or wind under the sea and on the Moon', () => {
    for (const node of ['U2', 'X1']) {
      const there = around(node, 'day');
      expect(there.last, node).toMatchObject({ sky: false, sun: false, wind: false, rain: false });
      expect(there.atWelcome, node).toMatchObject({ sky: false, sun: false, polder: false });
    }
  });

  it('keeps a word for the last stretch before the finish line', () => {
    const lines = SITUATION_LINES.finish.REFERENCE!.map((n) => `GRANDMA_GAME.QUOTE_REFERENCE_${n}`);
    // A last block of four minutes, ridden from its start to a minute from its end.
    const { quotes } = around('P1', 'day', 60, 180, 240);
    const first = quotes.find((q) => q.finish)!;
    // The last stretch opens a minute and a half before the line (crossed `FINISH_BEAT_S` early).
    expect(300 - FINISH_BEAT_S - first.t).toBeGreaterThan(88);
    expect(300 - FINISH_BEAT_S - first.t).toBeLessThanOrEqual(91);
    expect(lines).toContain(first.quote);
    expect(quotes.filter((q) => q.t < first.t).some((q) => lines.includes(q.quote))).toBe(false);
    // A ride that opens inside the last stretch (a reload) gets no such word out of the blue.
    const late = around('P1', 'day', 270, 5, 240);
    expect(late.quotes.every((q) => !lines.includes(q.quote))).toBe(true);
  });
});

describe('paintOf', () => {
  const say = (key: string) =>
    ({ 'GRANDMA_GAME.PERCENT': '{{value}}%', 'GRANDMA_GAME.STAGE_RAMP': '{{from}}→{{to}}%' })[
      key
    ] ?? key;
  const stage = (nextTarget: RideStage['nextTarget']): RideStage => ({
    index: 1,
    total: 3,
    kind: 'village',
    next: 'climb',
    remainingS: 30,
    target: { seconds: 600, percent: 55, from: null },
    nextTarget,
  });

  it('paints the next target on the road, a ramp from where it starts', () => {
    expect(paintOf(stage({ seconds: 300, percent: 95, from: null }), say)).toBe('95%');
    expect(paintOf(stage({ seconds: 120, percent: 110, from: 80 }), say)).toBe('80→110%');
  });

  it('paints nothing at the finish or before a block without a target', () => {
    expect(paintOf(stage(null), say)).toBeNull();
    expect(paintOf(stage({ seconds: null, percent: null, from: null }), say)).toBeNull();
  });
});
