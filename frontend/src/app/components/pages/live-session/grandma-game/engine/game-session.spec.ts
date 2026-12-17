import { describe, expect, it, vi } from 'vitest';
import { GameSession, WORLD_RECORDS } from './game-session';
import { designOf } from '../maps/world/road-design';
import { WORLD, WORLD_INDEX } from '../maps/world/world-map';
import type { RecordStore, RouteRecords } from './ride-records';

/** The road out of `node` that climbs the most. */
function steepestFrom(node: string): string {
  return [...WORLD_INDEX.roadsAt(node)].sort(
    (a, b) => WORLD_INDEX.otherEnd(b, node).z - WORLD_INDEX.otherEnd(a, node).z,
  )[0].id;
}

const flat = { node: 'P1', road: null };

describe('GameSession', () => {
  it('rides through the world and reports a coherent HUD snapshot', () => {
    const session = new GameSession({ node: 'A1' }, 70, undefined, 7);
    for (let t = 0; t < 120; t += 0.1)
      session.step(0.1, { powerW: 220, targetW: 220, paused: false });
    const hud = session.snapshot();
    expect(hud.distanceKm).toBeGreaterThan(0.5);
    expect(hud.speedKmh).toBeGreaterThan(10);
    expect(Math.abs(hud.lead)).toBeLessThan(4);
    expect(hud.togetherSeconds).toBeGreaterThan(60);
    expect(hud.region).toBe('ardennes');
  });

  it('slows down on cobbles', () => {
    const road = WORLD.roads.find((r) => designOf(r).cobbles.length > 0)!;
    const session = new GameSession({ node: road.from, road: road.id }, 70, undefined, 1);
    const [a, b] = session.track.heldLegs[0].cobbles[0];
    expect(session.surfaceAt((a + b) / 2)).toBeGreaterThan(1);
  });

  it('spawns funny events during a long ride', () => {
    const session = new GameSession(flat, 70, undefined, 3);
    const started: string[] = [];
    for (let t = 0; t < 300; t += 0.25) {
      session
        .step(0.25, { powerW: 200, targetW: 200, paused: false })
        .startedEvents.forEach((e) => started.push(e.kind));
    }
    expect(started.length).toBeGreaterThan(2);
  });

  it('reports the distance to the summit while climbing', () => {
    const session = new GameSession({ node: 'L1', road: steepestFrom('L1') }, 70, undefined, 5);
    let seen = false;
    for (let t = 0; t < 600 && !seen; t += 0.2) {
      session.step(0.2, { powerW: 250, targetW: 250, paused: false });
      seen = session.snapshot().toSummit !== null;
    }
    expect(seen).toBe(true);
  });

  it('follows the rider power in free ride (no target)', () => {
    const session = new GameSession(flat, 70);
    for (let t = 0; t < 60; t += 0.1) session.step(0.1, { powerW: 180, targetW: 0, paused: false });
    expect(session.snapshot().zone).toBe('zone');
  });

  it('rides as far at 4 frames a second as at 60 (physics is substepped)', () => {
    // Same event seed for both rides (the director mixes the clock into it).
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const input = { powerW: 230, targetW: 230, paused: false };
    const fast = new GameSession(flat, 70, undefined, 11);
    const slow = new GameSession(flat, 70, undefined, 11);
    for (let f = 0; f < 60 * 30; f++) fast.advance(1 / 60, input);
    for (let f = 0; f < 4 * 30; f++) slow.advance(0.25, input);
    const a = fast.snapshot();
    const b = slow.snapshot();
    expect(b.rideSeconds).toBeCloseTo(30, 5);
    expect(Math.abs(a.distanceKm - b.distanceKm) / a.distanceKm).toBeLessThan(0.01);
    vi.restoreAllMocks();
  });

  it('plays the attack game during a long ride on target', () => {
    const session = new GameSession(flat, 70, undefined, 2);
    const seen = { started: 0, caught: 0, rockets: false };
    for (let t = 0; t < 900; t += 0.25) {
      const tick = session.advance(0.25, { powerW: 230, targetW: 230, paused: false });
      seen.started += tick.play.attackStarted ? 1 : 0;
      seen.caught += tick.play.attackCaught ? 1 : 0;
      seen.rockets ||= tick.race.rocket > 0;
    }
    expect(seen.started).toBeGreaterThan(0);
    // Every finished attack was caught (the last one may still be on when the ride ends).
    expect(seen.caught).toBeGreaterThanOrEqual(seen.started - 1);
    expect(seen.caught).toBeGreaterThan(0);
    expect(seen.rockets).toBe(true);
  });

  it('hands out a recap with the on-target streak and the km of each region', () => {
    const session = new GameSession(flat, 70);
    for (let t = 0; t < 400; t += 0.1)
      session.step(0.1, { powerW: 220, targetW: 220, paused: false });
    const recap = session.recap();
    expect(recap.bestStreak).toBeGreaterThan(300);
    expect(recap.togetherPct).toBeGreaterThan(50);
    expect(recap.ghostLead).toBeNull();
    expect(recap.laps).toBe(0);
    const km = Object.values(recap.regions).reduce((s, v) => s + (v ?? 0), 0);
    expect(km).toBeCloseTo(recap.distanceKm, 0);
  });

  it('takes the road the rider picks at the junction ahead', () => {
    const session = new GameSession(flat, 70, undefined, 4);
    const j = session.track.junction;
    const other = (j.chosen + 1) % j.options.length;
    session.choose(other);
    expect(session.track.junction.chosen).toBe(other);
    expect(session.track.junction.byUser).toBe(true);
    const last = session.track.heldLegs[session.track.heldLegs.length - 1];
    expect(last.road.id).toBe(j.options[other].road.id);
  });

  it('times a climb, remembers it and races the ghost of the ride before', () => {
    const saved = new Map<string, RouteRecords>();
    const store: RecordStore = {
      load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
      save: (id, records) => saved.set(id, structuredClone(records)),
    };
    const start = { node: 'L1', road: steepestFrom('L1') };
    const rideFor = (watts: number, seconds: number) => {
      const session = new GameSession(start, 70, store, 9);
      let ghostSeen = false;
      for (let t = 0; t < seconds; t += 0.25) {
        session.step(0.25, { powerW: watts, targetW: watts, paused: false });
        ghostSeen ||= session.snapshot().ghost !== null && t > 30;
      }
      session.finish();
      return { session, ghostSeen };
    };
    const first = rideFor(230, 900);
    expect(first.session.climbs.length).toBeGreaterThan(0);
    expect(first.ghostSeen).toBe(false);
    expect(saved.get(WORLD_RECORDS)?.ghost).toBeDefined();

    const second = rideFor(300, 900);
    expect(second.ghostSeen).toBe(true);
    expect(second.session.recap().ghostLead).toBeGreaterThan(0);
    expect(second.session.recap().ghostBeaten).toBe(true);
    expect(first.session.recap().ghostBeaten).toBe(false);
  });

  it('keeps the best time up a famous climb under its own name', () => {
    const saved = new Map<string, RouteRecords>();
    const store: RecordStore = {
      load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
      save: (id, records) => saved.set(id, structuredClone(records)),
    };
    const session = new GameSession({ node: 'A6', road: 'A6-A7' }, 70, store, 3);
    const paterberg = session.climbs.find((c) => c.id === 'paterberg')!;
    expect(paterberg.name).toBe('Paterberg');
    let named = '';
    let finished = false;
    for (let t = 0; t < 1500 && !finished; t += 0.25) {
      const tick = session.step(0.25, { powerW: 260, targetW: 260, paused: false });
      named ||= session.snapshot().climb?.name ?? '';
      finished = !!tick.play.climbFinished && session.race.riderDist >= paterberg.end;
    }
    expect(named).toBe('Paterberg');
    expect(finished).toBe(true);
    expect(session.recap().summits).toEqual(['paterberg']);
    session.finish();
    const best = saved.get(WORLD_RECORDS)?.byKey?.['climb:paterberg'];
    // 360 m at 12.6 % on cobbles with 260 W: between one and four minutes.
    expect(best).toBeGreaterThan(60);
    expect(best).toBeLessThan(240);
  });
});
