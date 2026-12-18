import { describe, expect, it } from 'vitest';
import {
  BADGES,
  CareerTracker,
  emptyCareer,
  experience,
  experienceFor,
  levelOf,
  sanitizeCareer,
} from './career';
import { challengeOf, CHALLENGES, dayKey, liveWeekStreak, weekIndex } from './daily-challenge';
import { MONUMENT_CLIMB_IDS } from '../maps/world/monument-climbs';
import type { RideRecap } from './game-session';

const ROUTES = ['polder', 'alpine'];

function recap(over: Partial<RideRecap> = {}): RideRecap {
  return {
    mapId: 'polder',
    rideSeconds: 0,
    distanceKm: 0,
    climbed: 0,
    togetherPct: 0,
    attacksCaught: 0,
    attacks: 0,
    bestStreak: 0,
    climbRecords: 0,
    summits: [],
    ghostLead: null,
    laps: 0,
    ghostBeaten: false,
    regions: {},
    ...over,
  };
}

describe('career', () => {
  it('adds only what changed since the last recap of the ride', () => {
    const tracker = new CareerTracker(emptyCareer(), 'day', ROUTES);
    tracker.update(recap({ rideSeconds: 60, distanceKm: 0.5 }));
    tracker.update(recap({ rideSeconds: 120, distanceKm: 1.1 }));
    expect(tracker.career.seconds).toBe(120);
    expect(tracker.career.km).toBeCloseTo(1.1);
    expect(tracker.career.routes['polder'].km).toBeCloseTo(1.1);
  });

  it('counts a ride once, after five minutes', () => {
    const tracker = new CareerTracker(emptyCareer(), 'dusk', ROUTES, () => 42);
    expect(tracker.update(recap({ rideSeconds: 200 }))).toEqual([]);
    expect(tracker.career.rides).toBe(0);
    expect(tracker.update(recap({ rideSeconds: 301 }))).toEqual(['firstRide']);
    tracker.update(recap({ rideSeconds: 900 }));
    expect(tracker.career.rides).toBe(1);
    expect(tracker.career.routes['polder'].rides).toBe(1);
    expect(tracker.career.ambiances).toEqual(['dusk']);
    expect(tracker.career.badges.firstRide).toBe(42);
  });

  it('awards a badge once', () => {
    const career = emptyCareer();
    const first = new CareerTracker(career, 'day', ROUTES);
    expect(first.update(recap({ rideSeconds: 400, bestStreak: 160 }))).toContain('onARoll');
    const second = new CareerTracker(career, 'day', ROUTES);
    expect(second.update(recap({ rideSeconds: 400, bestStreak: 200 }))).not.toContain('onARoll');
  });

  it('wants every route finished for the globetrotter badge', () => {
    const career = emptyCareer();
    new CareerTracker(career, 'day', ROUTES).update(recap({ laps: 1 }));
    expect(career.badges.globetrotter).toBeUndefined();
    new CareerTracker(career, 'day', ROUTES).update(recap({ mapId: 'alpine', laps: 1 }));
    expect(career.badges.globetrotter).toBeDefined();
  });

  it('counts the km of each region crossed, and visits a region from 1 km', () => {
    const career = emptyCareer();
    const tracker = new CareerTracker(career, 'day', ROUTES);
    tracker.update(recap({ distanceKm: 1.5, regions: { polder: 1.2, alpine: 0.3 } }));
    tracker.update(recap({ distanceKm: 3, regions: { polder: 1.5, alpine: 1.5 } }));
    expect(career.routes['polder'].km).toBeCloseTo(1.5);
    expect(career.routes['alpine'].km).toBeCloseTo(1.5);
    expect(career.badges.globetrotter).toBeDefined();
  });

  it('counts a beaten ghost once per ride', () => {
    const tracker = new CareerTracker(emptyCareer(), 'day', ROUTES);
    tracker.update(recap({ ghostBeaten: true }));
    tracker.update(recap({ ghostBeaten: true }));
    expect(tracker.career.ghostsBeaten).toBe(1);
    expect(tracker.career.badges.ghostBuster).toBeDefined();
  });

  it('takes a beaten ghost back when the ride falls behind it again', () => {
    const tracker = new CareerTracker(emptyCareer(), 'day', ROUTES);
    tracker.update(recap({ ghostBeaten: true }));
    tracker.update(recap({ ghostBeaten: false }));
    expect(tracker.career.ghostsBeaten).toBe(0);
    tracker.update(recap({ ghostBeaten: true }));
    expect(tracker.career.ghostsBeaten).toBe(1);
  });

  it('only judges time beside grandma on a real ride', () => {
    const tracker = new CareerTracker(emptyCareer(), 'day', ROUTES);
    tracker.update(recap({ rideSeconds: 600, togetherPct: 100 }));
    expect(tracker.career.bestTogether).toBe(0);
    tracker.update(recap({ rideSeconds: 1300, togetherPct: 93 }));
    expect(tracker.career.badges.inseparable).toBeDefined();
  });

  it('levels up with experience, each level asking more', () => {
    expect(levelOf(0)).toEqual({ level: 1, progress: 0, toNext: 100 });
    expect(levelOf(100).level).toBe(2);
    expect(levelOf(249).level).toBe(2);
    expect(levelOf(250).level).toBe(3);
    expect(experienceFor(5) - experienceFor(4)).toBeGreaterThan(
      experienceFor(4) - experienceFor(3),
    );
    const career = emptyCareer();
    career.km = 10;
    career.badges.firstRide = 1;
    expect(experience(career)).toBe(90);
    // An hour is worth as much whoever rides it: 240 for the time, the distance on top.
    career.seconds = 3600;
    expect(experience(career)).toBe(330);
  });

  it('drops malformed stored careers', () => {
    expect(sanitizeCareer('nope').rides).toBe(0);
    const career = sanitizeCareer({
      rides: 3,
      km: 'far',
      cookies: 10,
      routes: { polder: { rides: 2, laps: -1, km: 12 }, bad: null },
      ambiances: ['day', 'day', 4],
      summits: ['paterberg', 'paterberg', 'everest', 7],
      badges: { firstRide: 99, unknown: 1, sweetTooth: 5 },
    });
    expect(career.rides).toBe(3);
    expect(career.km).toBe(0);
    expect(career.routes).toEqual({ polder: { rides: 2, laps: 0, km: 12 } });
    expect(career.ambiances).toEqual(['day']);
    expect(career.summits).toEqual(['paterberg']);
    expect(career.badges).toEqual({ firstRide: 99 });
  });

  it('collects the famous climbs ridden to the top, over the rides', () => {
    const career = emptyCareer();
    const first = new CareerTracker(career, 'day', ROUTES);
    expect(first.update(recap({ summits: ['paterberg'] }))).toEqual(['firstSummit']);
    expect(first.update(recap({ summits: ['paterberg', 'koppenberg'] }))).toEqual([]);
    const second = new CareerTracker(career, 'day', ROUTES);
    const rest = MONUMENT_CLIMB_IDS.filter((id) => id !== 'paterberg');
    expect(second.update(recap({ summits: rest.slice(0, -1) }))).toEqual([]);
    expect(second.update(recap({ summits: rest }))).toEqual(['monuments']);
    expect(career.summits).toHaveLength(MONUMENT_CLIMB_IDS.length);
  });

  it('gives every badge a progress between 0 and 1', () => {
    const career = emptyCareer();
    for (const badge of BADGES) expect(badge.progress(career, ROUTES)).toBe(0);
  });
});

describe('a ride whose figures are not numbers', () => {
  it('adds nothing to the career, and takes nothing from it', () => {
    const career = emptyCareer();
    const tracker = new CareerTracker(career, 'day', ROUTES);
    tracker.update(recap({ rideSeconds: 600, distanceKm: 5, climbed: 40, regions: { polder: 5 } }));
    tracker.update(
      recap({
        rideSeconds: 660,
        distanceKm: NaN,
        climbed: NaN,
        bestStreak: NaN,
        togetherPct: NaN,
        regions: { polder: NaN },
      }),
    );
    expect(career.km).toBe(5);
    expect(career.climbed).toBe(40);
    expect(career.routes['polder'].km).toBe(5);
    expect(career.bestStreak).toBe(0);
    expect(career.seconds).toBe(660);
    expect(JSON.parse(JSON.stringify(career)).km).toBe(5);
  });
});

describe('daily challenge and weekly streak', () => {
  // 2026-12-10 is a Thursday.
  const at = (iso: string) => () => new Date(iso).getTime();

  it('wins the challenge of the day once, within one ride', () => {
    const day = dayKey(new Date('2026-12-10T10:00:00'));
    const challenge = challengeOf(day);
    const base = recap({ rideSeconds: 3600, togetherPct: 100 });
    const reached: RideRecap = {
      ...base,
      distanceKm: 40,
      bestStreak: 900,
      climbed: 900,
      attacksCaught: 5,
    };
    expect(challenge.value(reached)).toBeGreaterThanOrEqual(challenge.goal);
    const career = emptyCareer();
    const tracker = new CareerTracker(career, 'day', ROUTES, at('2026-12-10T10:00:00'));
    tracker.update(recap());
    expect(tracker.takeChallengeWin()).toBe(false);
    tracker.update(reached);
    expect(tracker.takeChallengeWin()).toBe(true);
    expect(tracker.takeChallengeWin()).toBe(false);
    const again = new CareerTracker(career, 'day', ROUTES, at('2026-12-10T18:00:00'));
    again.update(reached);
    expect(again.takeChallengeWin()).toBe(false);
    const nextDay = new CareerTracker(career, 'day', ROUTES, at('2026-12-11T10:00:00'));
    nextDay.update(recap());
    expect(career.challenge).toEqual({ day: '2026-12-11', best: 0, done: false });
  });

  it('gives every day a challenge and changes it over a week', () => {
    const keys = new Set<string>();
    for (let d = 1; d <= 28; d++)
      keys.add(challengeOf(`2026-11-${String(d).padStart(2, '0')}`).key);
    expect(keys.size).toBeGreaterThan(3);
    expect(CHALLENGES.every((c) => c.goal > 0)).toBe(true);
    // A short, slow ride (twenty minutes, 8 km, 100 m climbed) can win the day's challenge.
    const short = recap({ rideSeconds: 1200, distanceKm: 8, climbed: 100, togetherPct: 80 });
    const short2 = { ...short, bestStreak: 320, attacksCaught: 2 };
    for (const c of CHALLENGES) expect(c.value(short2), c.key).toBeGreaterThanOrEqual(c.goal);
  });

  it('counts weeks in a row with a ride', () => {
    const career = emptyCareer();
    const ride = (iso: string) =>
      new CareerTracker(career, 'day', ROUTES, at(iso)).update(recap({ rideSeconds: 400 }));
    ride('2026-11-30T10:00:00');
    ride('2026-12-02T10:00:00');
    expect(career.weekStreak).toBe(1);
    ride('2026-12-10T10:00:00');
    expect(career.weekStreak).toBe(2);
    expect(
      liveWeekStreak(career.weekStreak, career.lastWeek, new Date('2026-12-19T10:00:00')),
    ).toBe(2);
    expect(
      liveWeekStreak(career.weekStreak, career.lastWeek, new Date('2026-12-22T10:00:00')),
    ).toBe(0);
    ride('2026-12-28T10:00:00');
    expect(career.weekStreak).toBe(1);
  });

  it('starts weeks on Monday', () => {
    expect(weekIndex(new Date('2026-12-13T23:00:00'))).toBe(
      weekIndex(new Date('2026-12-07T01:00:00')),
    );
    expect(weekIndex(new Date('2026-12-14T01:00:00'))).toBe(
      weekIndex(new Date('2026-12-07T01:00:00')) + 1,
    );
  });
});
