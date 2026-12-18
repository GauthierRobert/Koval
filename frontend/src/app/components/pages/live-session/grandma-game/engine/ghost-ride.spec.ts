import { describe, expect, it } from 'vitest';
import {
  beatsGhost,
  GhostCurve,
  ghostDistanceAt,
  GhostDuel,
  ghostDuration,
  GhostRace,
  GhostRecorder,
  ghostTimeTo,
  isGhostCurve,
  sharedRoad,
} from './ghost-ride';

/** A ride of `seconds` at a steady `speed` (m/s), on `roads` of 3 km each when given. */
function ride(seconds: number, speed: number, roads?: string[]): GhostCurve {
  const recorder = new GhostRecorder();
  roads?.forEach((road, i) => recorder.road(road, (i + 1) * 3000));
  for (let t = 0; t <= seconds; t += 1) recorder.sample(t, t * speed);
  return roads ? recorder.curve : { step: recorder.curve.step, dist: recorder.curve.dist };
}

describe('ghost ride', () => {
  it('records the distance every five seconds and replays it', () => {
    const curve = ride(600, 8);
    expect(ghostDuration(curve)).toBe(600);
    expect(ghostDistanceAt(curve, 0)).toBe(0);
    expect(ghostDistanceAt(curve, 302.5)).toBeCloseTo(2420, 0);
    expect(ghostDistanceAt(curve, 601)).toBeNull();
  });

  it('survives slow frames: a long gap fills the missing samples', () => {
    const recorder = new GhostRecorder();
    recorder.sample(62, 500);
    expect(recorder.curve.dist.length).toBe(13);
  });

  it('needs five minutes to become a ghost', () => {
    expect(beatsGhost(ride(200, 12), undefined)).toBe(false);
    expect(beatsGhost(ride(400, 6), undefined)).toBe(true);
  });

  it('tells when a ride reached a distance', () => {
    const curve = ride(600, 8);
    expect(ghostTimeTo(curve, 0)).toBe(0);
    expect(ghostTimeTo(curve, 2420)).toBeCloseTo(302.5, 1);
    expect(ghostTimeTo(curve, 4800)).toBe(600);
    expect(ghostTimeTo(curve, 4801)).toBeNull();
  });

  it('replaces the ghost only with a ride that covers its whole road faster', () => {
    const roads = ['a>', 'b>', 'c>', 'd>', 'e>'];
    const ghost = ride(1800, 8, roads);
    expect(beatsGhost(ride(1800, 9, roads), ghost)).toBe(true);
    expect(beatsGhost(ride(1800, 7, roads), ghost)).toBe(false);
    // Fast but not as far as the ghost went: a sprint does not erase a real ride.
    expect(beatsGhost(ride(600, 12, roads), ghost)).toBe(false);
    expect(beatsGhost(ride(1500, 9, roads), ghost)).toBe(false);
    expect(beatsGhost(ride(1650, 9, roads), ghost)).toBe(true);
    // The very same ride again is a tie, and a tie beats nobody.
    expect(beatsGhost(ride(1800, 8, roads), ghost)).toBe(false);
  });

  it('knows how far two rides took the same roads', () => {
    const ghost = ride(1800, 8, ['a>', 'b>', 'c>']);
    expect(sharedRoad(ride(600, 8, ['a>']), ghost)).toBe(Infinity);
    expect(sharedRoad(ride(600, 8, ['a>', 'b>', 'c>', 'd>']), ghost)).toBe(Infinity);
    expect(sharedRoad(ride(600, 8, ['a>', 'x>']), ghost)).toBe(3000);
    expect(sharedRoad(ride(600, 8, ['a>', 'b>', 'c<']), ghost)).toBe(6000);
    expect(sharedRoad(ride(600, 8, ['z>']), ghost)).toBe(0);
    // A ghost of before roads were remembered: only its first road is known.
    expect(sharedRoad(ride(600, 8, ['a>', 'b>']), ride(1800, 8))).toBe(3000);
  });

  it('judges two rides on the road they shared, not on the one each took after', () => {
    const ghost = ride(1800, 8, ['a>', 'b>', 'c>', 'd>', 'e>']);
    // Faster to the junction, then a road that climbs: slower overall, still the better ride.
    const climber = ride(1800, 8.5, ['a>', 'x>', 'y>', 'z>', 'w>', 'v>']);
    climber.dist = climber.dist.map((d) => (d > 3000 ? 3000 + (d - 3000) * 0.5 : d));
    expect(beatsGhost(climber, ghost)).toBe(true);
    // Slower to the junction, then a road that drops: further at the end, and not better.
    const descender = ride(1800, 7.5, ['a>', 'x>', 'y>', 'z>', 'w>', 'v>', 'u>']);
    descender.dist = descender.dist.map((d) => (d > 3000 ? 3000 + (d - 3000) * 1.5 : d));
    expect(beatsGhost(descender, ghost)).toBe(false);
    // Half an hour on another road does not replace an hour.
    const long = ride(3600, 8, ['a>', 'b>', 'c>', 'd>', 'e>', 'f>', 'g>', 'h>', 'i>', 'j>']);
    expect(beatsGhost(ride(1800, 9, ['a>', 'x>', 'y>', 'z>', 'w>', 'v>']), long)).toBe(false);
  });

  it('rejects malformed stored curves', () => {
    expect(isGhostCurve({ step: 5, dist: [0, 40, 80] })).toBe(true);
    expect(isGhostCurve({ step: 0, dist: [0, 40] })).toBe(false);
    expect(isGhostCurve({ step: 5, dist: [0, 'x'] })).toBe(false);
    expect(isGhostCurve({ step: 5, dist: [0, 40], roads: ['a>'], ends: [3000] })).toBe(true);
    expect(isGhostCurve({ step: 5, dist: [0, 40], roads: ['a>'] })).toBe(false);
    expect(isGhostCurve({ step: 5, dist: [0, 40], roads: [3], ends: [3000] })).toBe(false);
    expect(isGhostCurve(null)).toBe(false);
  });
});

describe('GhostDuel', () => {
  it('tells when you pass the ghost and when it passes you, once each', () => {
    const duel = new GhostDuel();
    expect(duel.update(30)).toBeNull();
    expect(duel.update(2)).toBeNull();
    expect(duel.update(-6)).toBe('passed');
    expect(duel.update(-20)).toBeNull();
    expect(duel.update(-3)).toBeNull();
    expect(duel.update(8)).toBe('lost');
  });

  it('says nothing at the start or once the ghost ride is over', () => {
    const duel = new GhostDuel();
    expect(duel.update(-10)).toBeNull();
    expect(duel.update(null)).toBeNull();
    expect(duel.update(10)).toBeNull();
  });
});

describe('GhostRace', () => {
  /** Rides `seconds` at `speed` against `ghost`, joining `roads` (3 km each) as they come. */
  const race = (ghost: GhostCurve | undefined, speed: number, seconds: number, roads: string[]) => {
    const duel = new GhostRace();
    duel.ghost = ghost;
    const moments: string[] = [];
    let joined = 0;
    for (let t = 0; t <= seconds; t += 1) {
      // A road is known a little before its junction, as on a ride.
      while (joined < roads.length && t * speed >= joined * 3000 - 60)
        duel.road(roads[joined], ++joined * 3000);
      const moment = duel.follow(t, t * speed);
      if (moment) moments.push(`${moment}@${t}`);
    }
    return { duel, moments, gap: duel.gap(seconds, seconds * speed) };
  };

  it('duels for as long as both ride the same roads', () => {
    const ghost = ride(1800, 8, ['a>', 'b>', 'c>', 'd>', 'e>']);
    const same = race(ghost, 8.2, 1700, ['a>', 'b>', 'c>', 'd>', 'e>']);
    // Pulling away from the start line is not "passing" anyone.
    expect(same.moments).toEqual([]);
    expect(same.gap).toBeCloseTo(-340, 0);
    expect(same.duel.lead).toBeCloseTo(340, 0);
  });

  it('ends the duel where the roads part, and says so once', () => {
    const ghost = ride(1800, 8, ['a>', 'b>', 'c>', 'd>', 'e>']);
    // Ahead of the ghost: the duel ends when the rider leaves its road.
    const ahead = race(ghost, 8.2, 900, ['a>', 'x>', 'y>']);
    expect(ahead.moments).toEqual(['parted@366']);
    expect(ahead.gap).toBeNull();
    expect(ahead.duel.lead).toBeGreaterThan(60);
    expect(ahead.duel.lead).toBeLessThan(80);
    // Behind it: the ghost is gone once the rider, nearing the junction, takes another road.
    const behind = race(ghost, 7.5, 900, ['a>', 'x>', 'y>']);
    expect(behind.moments).toEqual(['parted@392']);
    expect(behind.gap).toBeNull();
  });

  it('says nothing of roads parting when there is no ghost, or once its ride is over', () => {
    expect(race(undefined, 8, 900, ['a>', 'x>']).moments).toEqual([]);
    const short = ride(300, 8, ['a>', 'b>']);
    expect(race(short, 7, 900, ['a>', 'x>']).moments).toEqual([]);
  });

  it('hands the place over once the ghost is beaten, for good', () => {
    const roads = ['a>', 'b>', 'c>', 'd>', 'e>'];
    const ghost = ride(1800, 8, roads);
    const duel = new GhostRace();
    duel.ghost = ghost;
    roads.forEach((road, i) => duel.road(road, (i + 1) * 3000));
    for (let t = 0; t <= 1260; t += 1) duel.follow(t, t * 9.5);
    // Ahead after 21 minutes, but the ghost rode further than that: nothing is decided.
    expect(duel.keep()).toBeNull();
    expect(duel.beaten).toBe(false);
    for (let t = 1261; t <= 1600; t += 1) duel.follow(t, t * 9.5);
    const kept = duel.keep();
    expect(kept?.roads).toEqual(roads);
    expect(duel.beaten).toBe(true);
    // The curve handed over is a copy: the ride goes on without changing it.
    const length = kept!.dist.length;
    for (let t = 1601; t <= 1700; t += 1) duel.follow(t, 15200);
    expect(kept!.dist.length).toBe(length);
    expect(duel.keep()?.dist.length).toBeGreaterThan(length);
    expect(duel.beaten).toBe(true);
  });
});
