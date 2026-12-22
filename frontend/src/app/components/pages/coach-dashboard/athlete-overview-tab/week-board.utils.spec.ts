import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SessionData } from '../../../../models/session-types.model';
import {
  buildWeekBoard,
  plannedDuration,
  sportShares,
  weekTotals,
  workoutTitle,
} from './week-board.utils';

const w = (over: Partial<ScheduledWorkout>): ScheduledWorkout =>
  ({
    id: 'w',
    trainingId: 'abcdef123456',
    athleteId: 'a',
    assignedBy: 'c',
    scheduledDate: '2026-12-07',
    status: 'PENDING',
    sportType: 'CYCLING',
    ...over,
  }) as ScheduledWorkout;

describe('week board utils', () => {
  it('lays out seven days from Monday with their workouts, today and past flags', () => {
    const days = buildWeekBoard(
      new Date(2026, 11, 7),
      [
        w({ id: 'a', scheduledDate: '2026-12-07' }),
        w({ id: 'b', scheduledDate: '2026-12-09' }),
        w({ id: 'c', scheduledDate: '2026-12-09' }),
      ],
      new Date(2026, 11, 8, 15),
    );
    expect(days.map((d) => d.key)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(days[0].isPast).toBe(true);
    expect(days[1].isToday).toBe(true);
    expect(days[2].workouts.map((x) => x.id)).toEqual(['b', 'c']);
    expect(days[6].workouts).toEqual([]);
  });

  it('totals only coach-assigned workouts', () => {
    const totals = weekTotals(
      [
        w({ status: 'COMPLETED', totalDurationSeconds: 3600, tss: 60.4 }),
        w({ totalDurationSeconds: 1800, tss: 30 }),
        w({ isClubSession: true, totalDurationSeconds: 7200, tss: 100 }),
      ],
      '2026-12-07',
    );
    expect(totals).toEqual({
      planned: 2,
      completed: 1,
      due: 1,
      plannedSeconds: 5400,
      plannedTss: 90,
    });
  });

  it('counts as due what has an outcome or whose day has passed, like the server', () => {
    const totals = weekTotals(
      [
        w({ status: 'COMPLETED', scheduledDate: '2026-12-12' }),
        w({ status: 'SKIPPED' }),
        w({ scheduledDate: '2026-12-08' }),
        w({ scheduledDate: '2026-12-09' }),
      ],
      '2026-12-09',
    );
    expect(totals).toMatchObject({ planned: 4, completed: 1, due: 3 });
  });

  it('formats compact durations', () => {
    expect(plannedDuration(0)).toBe('');
    expect(plannedDuration(2700)).toBe('45 min');
    expect(plannedDuration(3600)).toBe('1h');
    expect(plannedDuration(5400)).toBe('1h 30m');
  });

  it('falls back to a short id when a workout has no title', () => {
    expect(workoutTitle(w({ trainingTitle: 'Sweet spot' }))).toBe('Sweet spot');
    expect(workoutTitle(w({}))).toBe('W-abcdef12');
  });

  it('shares sessions per sport', () => {
    const s = (sportType: string) => ({ sportType }) as SessionData;
    expect(sportShares([s('RUNNING'), s('CYCLING'), s('CYCLING'), s('CYCLING')])).toEqual([
      { sport: 'CYCLING', count: 3, pct: 75 },
      { sport: 'RUNNING', count: 1, pct: 25 },
    ]);
    expect(sportShares([])).toEqual([]);
  });
});
