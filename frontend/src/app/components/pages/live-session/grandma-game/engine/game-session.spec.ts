import { describe, expect, it, vi } from 'vitest';
import { GameSession } from './game-session';
import { findMap } from '../maps/route-catalog';
import type { RecordStore, RouteRecords } from './ride-records';

describe('GameSession', () => {
  it('rides a map and reports a coherent HUD snapshot', () => {
    const session = new GameSession(findMap('ardennes'), 70);
    for (let t = 0; t < 120; t += 0.1)
      session.step(0.1, { powerW: 220, targetW: 220, paused: false });
    const hud = session.snapshot();
    expect(hud.distanceKm).toBeGreaterThan(0.5);
    expect(hud.speedKmh).toBeGreaterThan(10);
    expect(Math.abs(hud.lead)).toBeLessThan(4);
    expect(hud.togetherSeconds).toBeGreaterThan(60);
    expect(hud.lapFraction).toBeGreaterThan(0);
    expect(hud.altitude).toBeGreaterThan(150);
  });

  it('slows down on cobbles', () => {
    const session = new GameSession(findMap('ardennes'), 70);
    const cobbled = findMap('ardennes').sections[0];
    expect(
      session.surfaceAt(((cobbled.from + cobbled.to) / 2) * session.track.length),
    ).toBeGreaterThan(1);
    expect(session.surfaceAt(0)).toBe(1);
  });

  it('spawns funny events during a long ride', () => {
    const session = new GameSession(findMap('polder'), 70);
    const started: string[] = [];
    for (let t = 0; t < 300; t += 0.25) {
      session
        .step(0.25, { powerW: 200, targetW: 200, paused: false })
        .startedEvents.forEach((e) => started.push(e.kind));
    }
    expect(started.length).toBeGreaterThan(2);
  });

  it('reports the distance to the summit while climbing', () => {
    const session = new GameSession(findMap('alpine'), 70);
    for (let t = 0; t < 600; t += 0.2)
      session.step(0.2, { powerW: 250, targetW: 250, paused: false });
    expect(session.snapshot().toSummit).not.toBeNull();
  });

  it('follows the rider power in free ride (no target)', () => {
    const session = new GameSession(findMap('polder'), 70);
    for (let t = 0; t < 60; t += 0.1) session.step(0.1, { powerW: 180, targetW: 0, paused: false });
    expect(session.snapshot().zone).toBe('zone');
  });

  it('rides as far at 4 frames a second as at 60 (physics is substepped)', () => {
    // Same event seed for both rides (the director mixes the clock into it).
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const input = { powerW: 230, targetW: 230, paused: false };
    const fast = new GameSession(findMap('polder'), 70);
    const slow = new GameSession(findMap('polder'), 70);
    for (let f = 0; f < 60 * 30; f++) fast.advance(1 / 60, input);
    for (let f = 0; f < 4 * 30; f++) slow.advance(0.25, input);
    const a = fast.snapshot();
    const b = slow.snapshot();
    expect(b.rideSeconds).toBeCloseTo(30, 5);
    expect(Math.abs(a.distanceKm - b.distanceKm) / a.distanceKm).toBeLessThan(0.01);
    vi.restoreAllMocks();
  });

  it('plays the attack and cookie games during a long ride on target', () => {
    const session = new GameSession(findMap('polder'), 70);
    const seen = { started: 0, caught: 0, cookies: 0, rockets: false };
    for (let t = 0; t < 900; t += 0.25) {
      const tick = session.advance(0.25, { powerW: 230, targetW: 230, paused: false });
      seen.started += tick.play.attackStarted ? 1 : 0;
      seen.caught += tick.play.attackCaught ? 1 : 0;
      seen.cookies += tick.play.cookiesCollected;
      seen.rockets ||= tick.race.rocket > 0;
    }
    expect(seen.started).toBeGreaterThan(0);
    // Every finished attack was caught (the last one may still be on when the ride ends).
    expect(seen.caught).toBeGreaterThanOrEqual(seen.started - 1);
    expect(seen.caught).toBeGreaterThan(0);
    expect(seen.rockets).toBe(true);
    expect(session.snapshot().cookies).toBe(seen.cookies);
    expect(seen.cookies).toBeGreaterThan(10);
  });

  it('multiplies cookies on a streak and hands out a recap', () => {
    const session = new GameSession(findMap('polder'), 70);
    let collected = 0;
    let level = 0;
    for (let t = 0; t < 400; t += 0.1) {
      const play = session.step(0.1, { powerW: 220, targetW: 220, paused: false }).play;
      collected += play.cookiesCollected;
      level = Math.max(level, play.streakLevel);
    }
    const hud = session.snapshot();
    expect(level).toBe(3);
    expect(hud.streak.multiplier).toBe(3);
    expect(hud.cookies).toBe(collected);
    const recap = session.recap();
    expect(recap.cookies).toBe(collected);
    expect(recap.bestStreak).toBeGreaterThan(300);
    expect(recap.togetherPct).toBeGreaterThan(50);
    expect(recap.ghostLead).toBeNull();
  });

  it('times a climb, remembers it and races the ghost of the ride before', () => {
    const saved = new Map<string, RouteRecords>();
    const store: RecordStore = {
      load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
      save: (id, records) => saved.set(id, structuredClone(records)),
    };
    const rideFor = (watts: number, seconds: number) => {
      const session = new GameSession(findMap('alpine'), 70, store);
      const results: boolean[] = [];
      let ghostSeen = false;
      for (let t = 0; t < seconds; t += 0.25) {
        const play = session.step(0.25, { powerW: watts, targetW: watts, paused: false }).play;
        if (play.climbFinished) results.push(play.climbFinished.record);
        ghostSeen ||= session.snapshot().ghost !== null && t > 30;
      }
      session.finish();
      return { session, results, ghostSeen };
    };
    const first = rideFor(230, 900);
    expect(first.session.climbs.length).toBeGreaterThan(0);
    expect(first.ghostSeen).toBe(false);
    expect(saved.get('alpine')?.ghost).toBeDefined();

    const second = rideFor(300, 900);
    expect(second.ghostSeen).toBe(true);
    expect(second.session.recap().ghostLead).toBeGreaterThan(0);
    expect(second.session.recap().ghostBeaten).toBe(true);
    expect(first.session.recap().ghostBeaten).toBe(false);
  });

  it('times laps against the best one and counts them', () => {
    const saved = new Map<string, RouteRecords>();
    const store: RecordStore = {
      load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
      save: (id, records) => saved.set(id, structuredClone(records)),
    };
    const lapAt = (watts: number) => {
      const session = new GameSession(findMap('polder'), 70, store);
      for (let t = 0; t < 3600; t += 0.5) {
        const tick = session.step(0.5, { powerW: watts, targetW: watts, paused: false });
        if (tick.play.lapFinished) return { lap: tick.play.lapFinished, session, tick };
      }
      throw new Error('no lap finished');
    };
    const first = lapAt(180);
    expect(first.lap).toMatchObject({ previousBest: null, record: true });
    expect(first.tick.ghostGap).toBeNull();
    expect(first.session.recap().laps).toBe(1);
    expect(saved.get('polder')?.bestLap).toBeCloseTo(first.lap.seconds);

    const faster = lapAt(260);
    expect(faster.lap.record).toBe(true);
    expect(faster.lap.previousBest).toBeCloseTo(first.lap.seconds);
    expect(faster.lap.seconds).toBeLessThan(first.lap.seconds);
    expect(lapAt(150).lap.record).toBe(false);
  });
});
