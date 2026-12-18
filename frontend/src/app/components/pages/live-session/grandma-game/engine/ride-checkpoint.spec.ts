import { describe, expect, it } from 'vitest';
import { emptyCareer } from './career';
import type { Career, CareerStore } from './career';
import { GameSession } from './game-session';
import { CHECKPOINT_VERSION, readRideCheckpoint, RideCheckpoint } from './ride-checkpoint';
import type { RecordStore, RouteRecords } from './ride-records';
import { openRide, resumeRide, rideCheckpoint } from './ride-resume';
import { RideTally } from './ride-tally';
import { WORLD_INDEX } from '../maps/world/world-map';
import { RideProgress } from '../ride-progress';

const START = { node: 'P1', road: 'P1-P2' };
const RIDING = { powerW: 200, targetW: 200, paused: false };

function memoryRecords(): RecordStore & { records: RouteRecords } {
  const store = {
    records: { length: 0, climbs: [] } as RouteRecords,
    load: () => store.records,
    save: (_: string, records: RouteRecords) => void (store.records = records),
  };
  return store;
}

function memoryCareer(): CareerStore & { career: Career } {
  const store = {
    career: emptyCareer(),
    load: () => structuredClone(store.career),
    save: (career: Career) => void (store.career = structuredClone(career)),
  };
  return store;
}

function ride(session: GameSession, seconds: number, input = RIDING): void {
  for (let t = 0; t < seconds; t += 0.25) session.step(0.25, input);
}

/** What a reload does to a checkpoint: written as text, read back and checked. */
function reloaded(session: GameSession, career = new RideProgress(memoryCareer())) {
  const text = JSON.stringify(rideCheckpoint(session, career));
  return readRideCheckpoint(JSON.parse(text))!;
}

describe('ride checkpoint', () => {
  it('brings the ride back on the same roads, with its distance, time and figures', () => {
    const before = new GameSession(START, 70, undefined, 11);
    ride(before, 200);
    // The rider's own pick at the first junction, then on to the road after it.
    before.choose(before.track.junction.options.length - 1);
    ride(before, 500);
    expect(before.track.roads.length).toBeGreaterThan(1);
    const saved = reloaded(before);
    const after = resumeRide(saved.session, 70)!;

    expect(after.track.roads).toEqual(before.track.roads);
    expect(after.track.junction.at).toBe(before.track.junction.at);
    expect(after.track.junction.node.id).toBe(before.track.junction.node.id);
    const d = before.race.riderDist;
    expect(after.race.riderDist).toBe(d);
    expect(after.track.sample(d)).toEqual(before.track.sample(d));
    expect(after.track.sample(d + 1500)).toEqual(before.track.sample(d + 1500));
    expect(after.recap()).toEqual(before.recap());
    const hud = after.snapshot();
    expect(hud).toMatchObject({
      rideSeconds: before.race.rideSeconds,
      distanceKm: before.race.totalDistance / 1000,
      climbed: before.race.climbed,
      togetherSeconds: before.race.togetherSeconds,
      region: before.region,
      speedKmh: 0,
    });
    expect(hud.lead).toBeCloseTo(before.snapshot().lead, 5);

    // And it rides on from there: the same clock, the same road.
    ride(after, 60);
    expect(after.race.rideSeconds).toBeCloseTo(before.race.rideSeconds + 60, 5);
    expect(after.race.riderDist).toBeGreaterThan(d + 300);
    expect(after.recap().distanceKm).toBeGreaterThan(before.recap().distanceKm);
  });

  it('keeps the pick at the junction ahead, the rider’s or the game’s', () => {
    for (const byUser of [true, false]) {
      const before = new GameSession({ node: 'A2' }, 70, undefined, 5);
      ride(before, 30);
      const j = before.track.junction;
      const other = (j.chosen + 1) % j.options.length;
      if (byUser) before.choose(other);
      const after = resumeRide(reloaded(before).session, 70)!;
      expect(after.track.junction.chosen).toBe(byUser ? other : j.chosen);
      expect(after.track.junction.byUser).toBe(byUser);
    }
  });

  it('goes on with the duel against the ghost the ride started with', () => {
    const records = memoryRecords();
    const first = new GameSession(START, 70, records, 3);
    ride(first, 400, { ...RIDING, powerW: 150, targetW: 150 });
    first.finish();
    const ghost = Object.values(records.records.ghosts ?? {})[0];
    expect(ghost).toBeDefined();

    // A faster ride: after five minutes it has taken the ghost's place in the records.
    const before = new GameSession(START, 70, records, 4);
    ride(before, 330, { ...RIDING, powerW: 260, targetW: 260 });
    before.finish();
    expect(Object.values(records.records.ghosts ?? {})[0]).not.toEqual(ghost);
    const gap = before.snapshot().ghost!.gap;
    expect(gap).toBeLessThan(-50);

    const after = resumeRide(reloaded(before).session, 70, records)!;
    expect(after.hasGhost).toBe(true);
    expect(after.snapshot().ghost!.gap).toBeCloseTo(gap, 5);
    expect(after.recap()).toMatchObject({ ghostBeaten: true, ghostLead: before.recap().ghostLead });
    // The ride it becomes at the end is the whole ride, not what followed the reload.
    ride(after, 30, { ...RIDING, powerW: 260, targetW: 260 });
    after.finish();
    const kept = Object.values(records.records.ghosts ?? {})[0]!;
    expect((kept.dist.length - 1) * kept.step).toBeGreaterThanOrEqual(355);
    expect(kept.dist[1]).toBeGreaterThan(0);
  });

  it('goes on timing the climb the rider was on', () => {
    const up = [...WORLD_INDEX.roadsAt('L1')].sort(
      (a, b) => WORLD_INDEX.otherEnd(b, 'L1').z - WORLD_INDEX.otherEnd(a, 'L1').z,
    )[0];
    const before = new GameSession({ node: 'L1', road: up.id }, 70, undefined, 5);
    for (let t = 0; t < 900 && !before.snapshot().climb; t += 0.25) before.step(0.25, RIDING);
    ride(before, 20);
    const climb = before.snapshot().climb!;
    expect(climb).not.toBeNull();
    const after = resumeRide(reloaded(before).session, 70)!;
    expect(after.snapshot().climb).toEqual(climb);
    expect(after.climbs).toEqual(before.climbs);
  });

  it('starts afresh, without an error, when the checkpoint cannot be ridden again', () => {
    const before = new GameSession(START, 70, undefined, 11);
    ride(before, 400);
    const saved = reloaded(before);
    const broken = (change: (cp: RideCheckpoint) => void) => {
      const copy = structuredClone(saved);
      change(copy);
      return copy;
    };
    const gone = [
      broken((cp) => (cp.session.route.roads[1] = 'X1-X2>')),
      broken((cp) => (cp.session.route.roads[0] = 'X1-X2>')),
      broken((cp) => (cp.session.route.start = 'X1')),
      broken((cp) => (cp.session.race.riderDist = 1e7)),
    ];
    for (const cp of gone) {
      expect(readRideCheckpoint(cp)).not.toBeNull();
      expect(resumeRide(cp.session, 70)).toBeNull();
      const { session, career } = openRide(cp, START, 70);
      expect(career).toBeUndefined();
      expect(session.race.riderDist).toBe(0);
      expect(session.track.start.id).toBe('P1');
    }
    // A road picked at the junction ahead that is gone only loses the pick.
    const picked = broken((cp) => (cp.session.route.pick = 'X1-X2>'));
    expect(resumeRide(picked.session, 70)!.race.riderDist).toBe(before.race.riderDist);
  });

  it('takes nothing that is not a checkpoint of this version', () => {
    const saved = reloaded(new GameSession(START, 70, undefined, 2));
    expect(readRideCheckpoint(saved)).toEqual(saved);
    const not: unknown[] = [
      undefined,
      null,
      'ride',
      [],
      {},
      { ...saved, v: CHECKPOINT_VERSION - 1 },
      { ...saved, v: CHECKPOINT_VERSION + 1 },
      { ...saved, session: undefined },
      { ...saved, career: { ...saved.career, counted: 'yes' } },
      { ...saved, session: { ...saved.session, route: { ...saved.session.route, roads: [] } } },
      { ...saved, session: { ...saved.session, race: { ...saved.session.race, riderDist: null } } },
      { ...saved, session: { ...saved.session, ghost: { ...saved.session.ghost, dist: 'far' } } },
      { ...saved, session: { ...saved.session, streak: { seconds: -1, best: 3 } } },
    ];
    for (const raw of not) expect(readRideCheckpoint(raw)).toBeNull();
    expect(openRide(null, START, 70).session.race.rideSeconds).toBe(0);
  });

  it('does not count an attack the reload cut short', () => {
    const tally = new RideTally();
    const quiet = { lead: null, rockets: false, caught: false, escaped: false, calledOff: false };
    tally.attack({ ...quiet, started: true });
    tally.attack({ ...quiet, started: false, caught: true });
    tally.attack({ ...quiet, started: true });
    expect(tally.checkpoint(true)).toMatchObject({ attacks: 1, attacksCaught: 1 });
    expect(tally.checkpoint(false)).toMatchObject({ attacks: 2, attacksCaught: 1 });
    const back = new RideTally();
    back.resume({
      ...tally.checkpoint(true),
      summits: ['poggio', 'nowhere'],
      regionKm: { polder: 3.5, atlantis: 2 },
    });
    expect(back.summits).toEqual(['poggio']);
    expect(back.regionKm).toEqual({ polder: 3.5 });
  });

  it('counts the ride once in the career: only what follows the reload is added', () => {
    const store = memoryCareer();
    const progress = new RideProgress(store);
    progress.startRide('day');
    const before = new GameSession(START, 70, undefined, 11);
    ride(before, 400);
    const first = progress.record(before.recap()).outcome;
    expect(first.badges).toContain('firstRide');
    const km = store.career.km;
    expect(store.career.rides).toBe(1);
    const saved = reloaded(before, progress);

    // The page comes back: another career object, read from what was stored.
    const again = new RideProgress(store);
    const { session, career } = openRide(saved, START, 70);
    again.startRide('day', career);
    expect(again.record(session.recap()).outcome).toEqual(first);
    expect(store.career.km).toBeCloseTo(km, 9);
    ride(session, 100);
    const outcome = again.record(session.recap()).outcome;
    expect(store.career.rides).toBe(1);
    expect(store.career.km).toBeCloseTo(outcome.distanceKm, 6);
    expect(store.career.seconds).toBeCloseTo(outcome.rideSeconds, 6);
  });

  it('does not count twice what the career stored after the last checkpoint', () => {
    const store = memoryCareer();
    const progress = new RideProgress(store);
    progress.startRide('day');
    const before = new GameSession(START, 70, undefined, 11);
    // The checkpoint is written just before the ride is long enough to count…
    ride(before, 296);
    progress.record(before.recap());
    const saved = reloaded(before, progress);
    expect(store.career.rides).toBe(0);
    // …the career is stored again eight seconds later, and then the page closes.
    ride(before, 8);
    progress.record(before.recap());
    expect(store.career.rides).toBe(1);
    const counted = { km: store.career.km, seconds: store.career.seconds };

    const again = new RideProgress(store);
    const { session, career } = openRide(saved, START, 70);
    again.startRide('day', career);
    // Back at the checkpoint: those eight seconds are ridden again, and counted once.
    ride(session, 4);
    again.record(session.recap());
    expect(store.career).toMatchObject({ rides: 1, ...counted });
    ride(session, 100);
    const outcome = again.record(session.recap()).outcome;
    expect(store.career.rides).toBe(1);
    expect(store.career.seconds).toBeCloseTo(outcome.rideSeconds, 6);
    expect(store.career.km).toBeCloseTo(outcome.distanceKm, 2);

    // A ride that starts afresh owes nothing to the one before.
    const next = new RideProgress(store);
    next.startRide('day');
    const other = new GameSession(START, 70, undefined, 12);
    ride(other, 20);
    next.record(other.recap());
    expect(store.career.seconds).toBeCloseTo(outcome.rideSeconds + 20, 6);
  });
});
