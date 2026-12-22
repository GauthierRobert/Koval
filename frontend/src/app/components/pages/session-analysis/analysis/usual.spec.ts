import { describe, expect, it } from 'vitest';
import { SavedSession } from '../../../../services/history.service';
import { compareWithUsual } from './usual';

const ride = (id: string, day: number, over: Partial<SavedSession> = {}): SavedSession =>
  ({
    id,
    title: 'Ride',
    date: new Date(2026, 11, day, 9),
    sportType: 'CYCLING',
    totalDuration: 3600,
    tss: 60,
    avgPower: 200,
    avgHR: 140,
    avgSpeed: 8,
    ...over,
  }) as SavedSession;

const past = [ride('a', 1), ride('b', 3), ride('c', 5, { tss: 80 }), ride('d', 7)];

describe('compareWithUsual', () => {
  it('compares with the median of the sessions before it', () => {
    const r = compareWithUsual(
      ride('x', 10, { tss: 90, totalDuration: 5400, avgPower: 190 }),
      past,
    )!;
    expect(r.count).toBe(4);
    expect(r.level).toBe('bigger');
    expect(r.figures.map((f) => [f.delta, f.usual])).toEqual([
      ['+50%', '60 TSS'],
      ['+30 min', '1h 00m'],
      ['−10 W', '200 W'],
      ['±0 bpm', '140 bpm'],
    ]);
  });

  it('ignores later, older and other-sport sessions, and says nothing without enough', () => {
    const noise = [
      ride('later', 20),
      ride('run', 6, { sportType: 'RUNNING' }),
      ride('old', 1, { date: new Date(2026, 8, 1) }),
    ];
    expect(compareWithUsual(ride('x', 10), [...past.slice(1), ...noise])).toBeNull();
    expect(compareWithUsual(ride('x', 10), [...past, ...noise])?.count).toBe(4);
  });

  it('gives runs a pace: fewer seconds is faster', () => {
    const run = { sportType: 'RUNNING' as const, avgPower: 0 };
    const r = compareWithUsual(
      ride('x', 10, { ...run, avgSpeed: 4 }),
      past.map((s) => ({ ...s, ...run, avgSpeed: 3.2 })),
    )!;
    expect(r.figures[2]).toMatchObject({ delta: '−63 s/km', usual: '5:13 /km' });
  });
});
