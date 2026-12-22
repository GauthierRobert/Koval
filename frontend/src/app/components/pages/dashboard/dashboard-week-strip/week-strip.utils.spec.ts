import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { buildWeekProfile, buildWeekView } from './week-strip.utils';

// Thursday 4 December 2026 → week of Monday 30 November.
const TODAY = new Date(2026, 11, 4, 10);

const workout = (
  id: string,
  scheduledDate: string,
  status: ScheduledWorkout['status'],
  totalDurationSeconds = 3600,
): ScheduledWorkout =>
  ({
    id,
    scheduledDate,
    status,
    totalDurationSeconds,
    trainingTitle: id,
    sportType: 'CYCLING',
  }) as ScheduledWorkout;

const session = (id: string, date: Date, extra: Partial<SavedSession> = {}): SavedSession =>
  ({
    id,
    date,
    title: id,
    sportType: 'RUNNING',
    totalDuration: 1800,
    movingTime: 1800,
    ...extra,
  }) as SavedSession;

describe('buildWeekView', () => {
  it('lays out Monday to Sunday and flags today', () => {
    const view = buildWeekView([], [], TODAY);
    expect(view.days.map((d) => d.key)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(view.days.filter((d) => d.isToday).map((d) => d.key)).toEqual(['2026-12-04']);
  });

  it('classifies scheduled workouts and ignores other weeks', () => {
    const view = buildWeekView(
      [
        workout('done', '2026-11-30', 'COMPLETED'),
        workout('missed', '2026-12-01', 'PENDING'),
        workout('skipped', '2026-12-02', 'SKIPPED'),
        workout('today', '2026-12-04', 'PENDING'),
        workout('next-week', '2026-12-07', 'PENDING'),
      ],
      [],
      TODAY,
    );
    const kinds = view.days.flatMap((d) => d.items.map((i) => `${i.id}:${i.kind}`));
    expect(kinds).toEqual(['done:done', 'missed:missed', 'skipped:skipped', 'today:planned']);
    expect(view.progress.plannedSeconds).toBe(3 * 3600); // skipped is not planned time
  });

  it('shows a MISSED workout as missed, and as done once a session is linked', () => {
    const view = buildWeekView(
      [workout('late', '2026-11-30', 'MISSED'), workout('linked', '2026-12-01', 'MISSED')],
      [session('s1', new Date(2026, 11, 3, 7), { scheduledWorkoutId: 'linked' })],
      TODAY,
    );
    const kinds = view.days.flatMap((d) => d.items.map((i) => `${i.id}:${i.kind}`));
    expect(kinds).toEqual(['late:missed', 'linked:done']);
  });

  it('links sessions to their workout and lists unplanned ones', () => {
    const view = buildWeekView(
      [workout('w1', '2026-12-01', 'PENDING')],
      [
        session('s1', new Date(2026, 11, 1, 7), { scheduledWorkoutId: 'w1' }),
        session('s2', new Date(2026, 11, 3, 18)),
        session('old', new Date(2026, 10, 20, 18)),
      ],
      TODAY,
    );
    const items = view.days.flatMap((d) => d.items);
    expect(items.map((i) => [i.id, i.kind, i.sessionId])).toEqual([
      ['w1', 'done', 's1'],
      ['s2', 'unplanned', 's2'],
    ]);
    expect(view.progress.doneSeconds).toBe(3600);
    expect(view.progress.bySport).toEqual([{ sport: 'RUNNING', seconds: 3600, pct: 100 }]);
  });

  it('counts the plan of a workout marked as done without a recorded activity', () => {
    const view = buildWeekView([workout('w1', '2026-12-04', 'COMPLETED', 2700)], [], TODAY);
    expect(view.progress).toMatchObject({ doneSeconds: 2700, plannedSeconds: 2700 });
  });
});

describe('buildWeekProfile', () => {
  it('gives the longest day the highest summit and leaves rest days flat', () => {
    const { days } = buildWeekView(
      [workout('a', '2026-12-01', 'PENDING', 3600), workout('b', '2026-12-05', 'PENDING', 7200)],
      [],
      TODAY,
    );
    const { peaks, height, width } = buildWeekProfile(days);
    expect(width).toBe(700);
    expect(peaks[5].y).toBeLessThan(peaks[1].y);
    expect(peaks[1].y).toBeLessThan(height);
    expect(peaks[0].y).toBe(height);
    expect(peaks[5].seconds).toBe(7200);
  });

  it('draws only recorded work as done and ignores skipped workouts', () => {
    const { days } = buildWeekView(
      [workout('a', '2026-12-01', 'SKIPPED'), workout('b', '2026-12-05', 'PENDING')],
      [],
      TODAY,
    );
    const profile = buildWeekProfile(days);
    expect(profile.peaks[1].seconds).toBe(0);
    const heights = [...profile.done.matchAll(/ ([\d.]+)(?= [CZ])/g)].map((m) => Number(m[1]));
    expect(heights.every((h) => h === profile.height)).toBe(true);
  });

  it('stays flat for an empty week', () => {
    const { peaks, height } = buildWeekProfile(buildWeekView([], [], TODAY).days);
    expect(peaks.every((p) => p.y === height)).toBe(true);
  });
});
