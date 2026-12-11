import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { findMap } from '../maps/route-catalog';
import { rideReport } from './ride-report';

const extras = {
  lapDistance: 0,
  cadence: 90,
  effort: 1,
  paused: false,
  speech: null,
  banner: null,
};

describe('rideReport', () => {
  it('tells the picture where the riders are and how fast they go', () => {
    const session = new GameSession(findMap('polder'), 75);
    let tick = session.advance(0.05, { powerW: 200, targetW: 200, paused: false });
    for (let i = 0; i < 400; i++)
      tick = session.advance(0.05, { powerW: 200, targetW: 200, paused: false });
    const lap = session.track.wrap(tick.race.riderDist);
    const report = rideReport(tick, { ...extras, lapDistance: lap });
    expect(report.riderD).toBe(lap);
    expect(report.speed).toBeGreaterThan(3);
    expect(report.grandmaLead).toBeCloseTo(tick.race.grandmaDist - tick.race.riderDist, 6);
    for (const c of report.cookies) expect(c.ahead).toBeGreaterThan(-12);
    for (const e of report.events) {
      expect(e.progress).toBeGreaterThanOrEqual(0);
      expect(e.progress).toBeLessThanOrEqual(1);
    }
  });

  it('stands still while paused', () => {
    const session = new GameSession(findMap('polder'), 75);
    const tick = session.advance(0.05, { powerW: 200, targetW: 200, paused: false });
    const report = rideReport(tick, { ...extras, paused: true });
    expect(report.speed).toBe(0);
    expect(report.leadRate).toBe(0);
    expect(report.paused).toBe(true);
  });
});
