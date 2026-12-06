import { describe, expect, it } from 'vitest';
import { RaceMapPin } from '../../../../services/race.service';
import {
  goalClash,
  MapGoal,
  prepShares,
  prepStatus,
  seasonMonths,
  toMarkers,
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
  ];

  it('finds the nearest goal within two weeks, before or after', () => {
    expect(goalClash(pin('x', '2027-06-17'), goals)).toEqual({ goal: goals[1], days: -3 });
    expect(goalClash(pin('x', '2027-07-04'), goals)).toEqual({ goal: goals[0], days: 7 });
  });

  it('ignores goals further away and the race that is itself the goal', () => {
    expect(goalClash(pin('x', '2027-05-01'), goals)).toBeUndefined();
    expect(goalClash(pin('g1', '2027-06-27'), [goals[0]])).toBeUndefined();
  });

  it('prefers the higher priority when two goals are as close', () => {
    const tie: MapGoal[] = [
      { title: 'C race', date: '2027-03-01', priority: 'C' },
      { title: 'A race', date: '2027-03-11', priority: 'A' },
    ];
    expect(goalClash(pin('x', '2027-03-06'), tie)?.goal.title).toBe('A race');
  });
});

describe('toMarkers', () => {
  it('adds weeks out, prep window and goal priority, and drops undated pins', () => {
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
    expect(markers[1]).toMatchObject({ weeksOut: 4, prep: 'late', goalPriority: 'A' });
    expect(markers[1].clash).toBeUndefined();
  });
});

describe('seasonMonths', () => {
  it('counts every month from now to the last race, without gaps, and flags goal months', () => {
    const markers = toMarkers(
      [pin('a', '2027-01-20'), pin('b', '2027-04-04'), pin('c', '2027-04-25')],
      [],
      NOW,
    );
    const months = seasonMonths(markers, [{ title: 'G', date: '2027-04-25', priority: 'B' }], NOW);
    expect(months.map((m) => [m.key, m.total])).toEqual([
      ['2027-01', 1],
      ['2027-02', 0],
      ['2027-03', 0],
      ['2027-04', 2],
    ]);
    expect(months[0]).toMatchObject({ late: 1, ready: 0 });
    expect(months[3]).toMatchObject({ ready: 2, goalPriority: 'B' });
  });

  it('is empty without races', () => {
    expect(seasonMonths([], [], NOW)).toEqual([]);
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
