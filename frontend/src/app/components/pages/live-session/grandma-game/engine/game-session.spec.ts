import { describe, expect, it, vi } from 'vitest';
import { GameSession } from './game-session';
import { findMap } from '../maps/route-catalog';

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
});
