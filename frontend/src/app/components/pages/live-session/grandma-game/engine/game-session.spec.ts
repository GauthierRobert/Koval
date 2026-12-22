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

  it('has its chases on a free ride too: holding your own pace catches her', () => {
    const ride = (after: (t: number) => number) => {
      const session = new GameSession(flat, 70, undefined, 5);
      const seen = { started: 0, caught: 0, escaped: 0 };
      let attackAt = -1;
      for (let t = 0; t < 1500 && seen.caught + seen.escaped === 0; t += 0.25) {
        const powerW = attackAt < 0 ? 180 : after(t - attackAt);
        const tick = session.step(0.25, { powerW, targetW: 0, paused: false });
        if (tick.play.attackStarted) attackAt = t;
        seen.started += tick.play.attackStarted ? 1 : 0;
        seen.caught += tick.play.attackCaught ? 1 : 0;
        seen.escaped += tick.play.attackEscaped ? 1 : 0;
      }
      return { seen, recap: session.recap() };
    };
    const held = ride(() => 180);
    expect(held.seen).toEqual({ started: 1, caught: 1, escaped: 0 });
    // The whole ride at one pace, her attack included: one long streak.
    expect(held.recap.bestStreak).toBeGreaterThan(held.recap.rideSeconds - 30);
    // Letting go when she attacks: she is gone, and it is not her own power she is given.
    const dropped = ride(() => 90);
    expect(dropped.seen).toEqual({ started: 1, caught: 0, escaped: 1 });
    // Soft-pedalling along is no pace to chase with: she does not attack at all.
    const session = new GameSession(flat, 70, undefined, 5);
    let attacks = 0;
    for (let t = 0; t < 1500; t += 0.25)
      attacks += session.step(0.25, { powerW: 25, targetW: 0, paused: false }).play.attackStarted
        ? 1
        : 0;
    expect(attacks).toBe(0);
  });

  it('never attacks during a structured workout, and calls off a chase when one starts', () => {
    const quiet = new GameSession(flat, 70, undefined, 5);
    let started = 0;
    for (let t = 0; t < 1500; t += 0.25)
      started += quiet.step(0.25, { powerW: 220, targetW: 220, paused: false, attacks: false }).play
        .attackStarted
        ? 1
        : 0;
    expect(started).toBe(0);

    const session = new GameSession(flat, 70, undefined, 5);
    let t = 0;
    while (t < 1500 && session.snapshot().attack.phase === 'idle') {
      session.step(0.25, { powerW: 180, targetW: 0, paused: false });
      t += 0.25;
    }
    expect(session.snapshot().attack.phase).not.toBe('idle');
    session.step(0.25, { powerW: 220, targetW: 220, paused: false, attacks: false });
    expect(session.snapshot().attack.phase).toBe('idle');
    // A chase called off is not counted as one of her attacks.
    expect(session.recap().attacks).toBe(0);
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
    expect(Object.keys(saved.get(WORLD_RECORDS)?.ghosts ?? {})).toEqual([`L1>${start.road}`]);

    const second = rideFor(300, 900);
    expect(second.ghostSeen).toBe(true);
    expect(second.session.recap().ghostLead).toBeGreaterThan(0);
    expect(second.session.recap().ghostBeaten).toBe(true);
    expect(first.session.recap().ghostBeaten).toBe(false);

    // Another start has its own ghost: none yet, and this one stays.
    const elsewhere = new GameSession({ node: 'P1', road: null }, 70, store, 9);
    expect(elsewhere.hasGhost).toBe(false);
  });

  // Two hours of riding, half a second at a time: close to the default five seconds on a busy machine.
  it(
    'does not hand the ghost to a ride that led for a while and then faded',
    { timeout: 20_000 },
    () => {
      const saved = new Map<string, RouteRecords>();
      const store: RecordStore = {
        load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
        save: (id, records) => saved.set(id, structuredClone(records)),
      };
      const ride = (session: GameSession, watts: number, seconds: number) => {
        for (let t = 0; t < seconds; t += 0.5)
          session.advance(0.5, { powerW: watts, targetW: watts, paused: false });
      };
      const best = new GameSession(flat, 70, store, 5);
      ride(best, 200, 3600);
      best.finish();
      const ghost = Object.values(saved.get(WORLD_RECORDS)!.ghosts!)[0];
      expect(ghost.dist.length).toBeGreaterThan(700);
      expect(ghost.roads!.length).toBeGreaterThan(2);

      // Ahead after 21 minutes (a closed tab would end the ride there), then far too easy.
      const fading = new GameSession(flat, 70, store, 5);
      ride(fading, 260, 1260);
      fading.finish();
      expect(fading.recap().ghostLead).toBeGreaterThan(100);
      expect(fading.recap().ghostBeaten).toBe(false);
      ride(fading, 80, 2400);
      fading.finish();
      expect(fading.recap().ghostBeaten).toBe(false);
      expect(Object.values(saved.get(WORLD_RECORDS)!.ghosts!)[0]).toEqual(ghost);
    },
  );

  it('follows the roads of its ghost at junctions, until the rider picks another', () => {
    const saved = new Map<string, RouteRecords>();
    const store: RecordStore = {
      load: (id, length) => saved.get(id) ?? { length: Math.round(length), climbs: [] },
      save: (id, records) => saved.set(id, structuredClone(records)),
    };
    const start = { node: 'P1', road: 'P1-P2' };
    const ride = (session: GameSession, watts: number, seconds: number) => {
      const moments: string[] = [];
      for (let t = 0; t < seconds; t += 0.5) {
        const { play } = session.advance(0.5, { powerW: watts, targetW: watts, paused: false });
        if (play.ghostParted) moments.push('parted');
      }
      return moments;
    };
    const first = new GameSession(start, 70, store, 11);
    ride(first, 200, 2400);
    first.finish();
    const ghost = saved.get(WORLD_RECORDS)!.ghosts!['P1>P1-P2'];
    expect(ghost.roads!.length).toBeGreaterThan(3);

    // Another day, other dice at the junctions: left alone, the ride goes where its ghost went.
    const faithful = new GameSession(start, 70, store, 12345);
    expect(ride(faithful, 215, 2000)).toEqual([]);
    expect(faithful.snapshot().ghost).not.toBeNull();
    faithful.finish();
    expect(saved.get(WORLD_RECORDS)!.ghosts!['P1>P1-P2']).toEqual(ghost);

    // The rider turns off at the first junction: the duel ends there, said once.
    const curious = new GameSession(start, 70, store, 12345);
    const junction = curious.track.junction;
    curious.choose((junction.chosen + 1) % junction.options.length);
    expect(ride(curious, 215, 2000)).toEqual(['parted']);
    expect(curious.snapshot().ghost).toBeNull();
    expect(curious.recap().ghostLead).not.toBeNull();
  });

  it('lets the medal of a caught attack stand: no "back together" right after', () => {
    const session = new GameSession(flat, 70, undefined, 6);
    let caught = 0;
    let regroupedAfterCatch = 0;
    let sinceCatch = Infinity;
    for (let t = 0; t < 3600; t += 0.05) {
      const tick = session.step(0.05, { powerW: 200, targetW: 200, paused: false });
      sinceCatch += 0.05;
      if (tick.play.attackCaught) {
        caught++;
        sinceCatch = 0;
      }
      if (tick.race.justRegrouped && sinceCatch < 5) regroupedAfterCatch++;
    }
    expect(caught).toBeGreaterThan(2);
    expect(regroupedAfterCatch).toBe(0);
  });

  it('says how much of the ride was side by side without counting her attacks', () => {
    const session = new GameSession(flat, 70, undefined, 6);
    for (let t = 0; t < 3600; t += 0.25)
      session.advance(0.25, { powerW: 200, targetW: 200, paused: false });
    const recap = session.recap();
    expect(recap.attacks).toBeGreaterThan(2);
    // On target for the whole hour: the attacks no longer cost a tenth of it.
    expect(recap.togetherPct).toBeGreaterThanOrEqual(95);
    expect(session.snapshot().togetherPct).toBe(recap.togetherPct);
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

  /** A trainer let go at 170 W that ERG brings to the target in `rampS` seconds. */
  const ergDown = (t: number, target: number, rampS = 2.5) =>
    170 + (target - 170) * Math.min(1, t / rampS);

  it('does not open the ride on "too hard" when the legs were spinning before the start', () => {
    const session = new GameSession(flat, 70, undefined, 2);
    // Behind the start menu: paused, the rider already turning the pedals at 170 W.
    for (let t = 0; t < 5; t += 0.05)
      session.advance(0.05, { powerW: 170, targetW: 120, paused: true });
    const zones = new Set<string>();
    let rockets = 0;
    for (let t = 0; t < 12; t += 0.05) {
      const tick = session.advance(0.05, { powerW: ergDown(t, 120), targetW: 120, paused: false });
      zones.add(tick.race.zone);
      rockets = Math.max(rockets, tick.race.rocket);
    }
    expect([...zones]).toEqual(['zone']);
    expect(rockets).toBe(0);
  });

  it('gives the same grace when the ride sets off again after a pause', () => {
    const session = new GameSession(flat, 70, undefined, 2);
    const ride = (seconds: number, power: (t: number) => number, paused = false) => {
      const zones = new Set<string>();
      for (let t = 0; t < seconds; t += 0.05)
        zones.add(session.advance(0.05, { powerW: power(t), targetW: 200, paused }).race.zone);
      return [...zones];
    };
    ride(60, () => 200);
    ride(30, () => 0, true);
    // Back on the pedals from a standstill, up to the target in eight seconds.
    expect(ride(20, (t) => Math.min(200, t * 25))).toEqual(['zone']);
    // And a pause forgives nothing for long: not pedalling is told after the grace.
    ride(5, () => 0, true);
    expect(ride(20, () => 0).at(-1)).toBe('low');
  });
});
