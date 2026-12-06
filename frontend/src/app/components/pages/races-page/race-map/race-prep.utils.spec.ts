import { describe, expect, it } from 'vitest';
import { RaceMapPin } from '../../../../services/race.service';
import {
  assessRace,
  goalClash,
  isPreparable,
  MapGoal,
  prepShares,
  prepStatus,
  seasonMonths,
  toMarkers,
  tuneUpFor,
} from './race-prep.utils';

const NOW = new Date(2027, 0, 10); // Sunday 10 January 2027

function pin(id: string, scheduledDate: string, extra: Partial<RaceMapPin> = {}): RaceMapPin {
  return {
    id,
    title: id,
    sport: 'RUNNING',
    scheduledDate,
    verified: true,
    latitude: 50,
    longitude: 4,
    ...extra,
  };
}

describe('prepStatus', () => {
  it('compares the weeks left with the short and typical build of the distance', () => {
    expect(prepStatus(20, 'RUN_MARATHON')).toBe('ready');
    expect(prepStatus(18, 'RUN_MARATHON')).toBe('ready');
    expect(prepStatus(12, 'RUN_MARATHON')).toBe('tight');
    expect(prepStatus(11, 'RUN_MARATHON')).toBe('late');
    expect(prepStatus(11, 'RUN_5K')).toBe('ready');
  });

  it('uses a middle build when the distance is unknown', () => {
    expect(prepStatus(12)).toBe('ready');
    expect(prepStatus(6)).toBe('tight');
    expect(prepStatus(5)).toBe('late');
  });
});

describe('goalClash', () => {
  const goals: MapGoal[] = [
    { raceId: 'g1', title: 'Nice', date: '2027-06-27', priority: 'A' },
    { title: 'Club 10k', date: '2027-06-20', priority: 'C' },
    { title: 'Half', date: '2027-09-12', priority: 'B' },
  ];

  it('finds a race within two weeks of an A goal, before or after', () => {
    expect(goalClash(pin('x', '2027-06-17'), goals)).toEqual({ goal: goals[0], days: -10 });
    expect(goalClash(pin('x', '2027-07-04'), goals)).toEqual({ goal: goals[0], days: 7 });
  });

  it('gives B goals one week and never flags C goals (training races)', () => {
    expect(goalClash(pin('x', '2027-09-06'), goals)).toEqual({ goal: goals[2], days: -6 });
    expect(goalClash(pin('x', '2027-09-03'), goals)).toBeUndefined();
    expect(goalClash(pin('x', '2027-06-20'), [goals[1]])).toBeUndefined();
  });

  it('ignores goals further away and the race that is itself the goal', () => {
    expect(goalClash(pin('x', '2027-05-01'), goals)).toBeUndefined();
    expect(goalClash(pin('g1', '2027-06-27'), [goals[0]])).toBeUndefined();
  });

  it('prefers the higher priority when two goals are as close', () => {
    const tie: MapGoal[] = [
      { title: 'B race', date: '2027-03-01', priority: 'B' },
      { title: 'A race', date: '2027-03-11', priority: 'A' },
    ];
    expect(goalClash(pin('x', '2027-03-06'), tie)?.goal.title).toBe('A race');
  });
});

describe('tuneUpFor / assessRace', () => {
  const ironman: MapGoal = {
    raceId: 'im',
    title: 'Ironman',
    date: '2027-07-04',
    priority: 'A',
    sport: 'TRIATHLON',
    distanceCategory: 'TRI_IRONMAN',
  };
  const tri = (id: string, date: string, distanceCategory: RaceMapPin['distanceCategory']) =>
    pin(id, date, { sport: 'TRIATHLON', distanceCategory });

  it('suggests a shorter same-sport race 3 to 8 weeks before an A goal', () => {
    expect(tuneUpFor(tri('x', '2027-06-06', 'TRI_HALF'), [ironman])).toEqual({
      goal: ironman,
      days: 28,
    });
    expect(tuneUpFor(tri('x', '2027-06-20', 'TRI_HALF'), [ironman])).toBeUndefined();
    expect(tuneUpFor(tri('x', '2027-04-25', 'TRI_HALF'), [ironman])).toBeUndefined();
    expect(tuneUpFor(tri('x', '2027-06-06', 'TRI_ULTRA'), [ironman])).toBeUndefined();
    expect(tuneUpFor(pin('x', '2027-06-06'), [ironman])).toBeUndefined();
    expect(tuneUpFor(tri('x', '2027-06-06', 'TRI_HALF'), [{ ...ironman, priority: 'B' }])).toBe(
      undefined,
    );
  });

  it('counts a tune-up as preparable even when its own build would not fit', () => {
    const now = new Date(2027, 4, 10); // 10 May 2027: 4 weeks to the half
    const half = tri('x', '2027-06-06', 'TRI_HALF');
    expect(assessRace(half, [], now)).toMatchObject({ prep: 'late' });
    expect(isPreparable(assessRace(half, [], now))).toBe(false);
    const withGoal = assessRace(half, [ironman], now);
    expect(withGoal).toMatchObject({ prep: 'ready', tuneUp: { days: 28 } });
    expect(isPreparable(withGoal)).toBe(true);
  });

  it('never suggests a goal as a tune-up, and leaves undated races out', () => {
    const now = new Date(2027, 4, 10);
    const ownHalf: MapGoal = { ...ironman, raceId: 'half', priority: 'B', date: '2027-06-06' };
    const half = tri('half', '2027-06-06', 'TRI_HALF');
    expect(assessRace(half, [ironman, ownHalf], now)?.tuneUp).toBeUndefined();
    expect(assessRace(pin('x', undefined as unknown as string), [], now)).toBeNull();
  });
});

describe('toMarkers', () => {
  it('adds weeks out and prep window, and drops undated pins', () => {
    const goals: MapGoal[] = [{ raceId: 'b', title: 'B', date: '2027-02-07', priority: 'A' }];
    const markers = toMarkers(
      [
        pin('a', '2027-06-06', { distanceCategory: 'RUN_MARATHON' }),
        pin('b', '2027-02-07', { distanceCategory: 'RUN_MARATHON' }),
        pin('c', undefined as unknown as string),
      ],
      goals,
      NOW,
    );
    expect(markers.map((m) => m.id)).toEqual(['a', 'b']);
    expect(markers[0]).toMatchObject({ weeksOut: 21, buildWeeks: 18, prep: 'ready' });
    expect(markers[1]).toMatchObject({ weeksOut: 4, prep: 'late' });
    expect(markers[1]).not.toHaveProperty('goalPriority');
    expect(markers[1].clash).toBeUndefined();
  });
});

describe('seasonMonths', () => {
  it('counts every month from now to the last race, without gaps', () => {
    const markers = toMarkers(
      [pin('a', '2027-01-20'), pin('b', '2027-04-04'), pin('c', '2027-04-25')],
      [],
      NOW,
    );
    const months = seasonMonths(markers, NOW);
    expect(months.map((m) => [m.key, m.total])).toEqual([
      ['2027-01', 1],
      ['2027-02', 0],
      ['2027-03', 0],
      ['2027-04', 2],
    ]);
    expect(months[0]).toMatchObject({ late: 1, ready: 0 });
    expect(months[3]).toMatchObject({ ready: 2 });
  });

  it('is empty without races', () => {
    expect(seasonMonths([], NOW)).toEqual([]);
  });
});

describe('prepShares', () => {
  it('splits a group into whole percentages that add up to 100', () => {
    expect(prepShares([{ prep: 'ready' }, { prep: 'tight' }, { prep: 'late' }])).toEqual({
      ready: 33,
      tight: 33,
      late: 34,
    });
  });
});
