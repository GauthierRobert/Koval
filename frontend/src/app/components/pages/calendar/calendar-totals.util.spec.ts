import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { CalendarEntry } from './calendar.utils';
import { formatDistance, sportTotals, toTotalsRows } from './calendar-totals.util';

const workout = (over: Partial<ScheduledWorkout> = {}): ScheduledWorkout => ({
  id: 'sw-1',
  trainingId: 't-1',
  athleteId: 'u-1',
  assignedBy: 'u-1',
  scheduledDate: '2026-12-02',
  status: 'PENDING',
  sportType: 'CYCLING',
  totalDurationSeconds: 3600,
  tss: 60,
  estimatedDistance: 30000,
  ...over,
});

const session = (over: Partial<SavedSession> = {}): SavedSession =>
  ({
    id: 's-1',
    title: 'Ride',
    date: new Date('2026-12-02T08:00:00'),
    totalDuration: 3000,
    tss: 50,
    totalDistance: 25000,
    sportType: 'CYCLING',
    ...over,
  }) as SavedSession;

describe('sportTotals', () => {
  it('splits planned and done volume per sport, swim first', () => {
    const entries: CalendarEntry[] = [
      { kind: 'scheduled', scheduled: workout() },
      {
        kind: 'fused',
        scheduled: workout({ id: 'sw-2', sportType: 'RUNNING', estimatedDistance: 10000 }),
        session: session({ id: 's-2', sportType: 'RUNNING', totalDistance: 11000, tss: 70 }),
      },
      { kind: 'standalone', session: session({ id: 's-3', sportType: 'SWIMMING' }) },
    ];
    const totals = sportTotals(entries);

    expect(totals.map((t) => t.sport)).toEqual(['SWIMMING', 'CYCLING', 'RUNNING']);
    const cycling = totals.find((t) => t.sport === 'CYCLING')!;
    expect(cycling).toMatchObject({ plannedSec: 3600, plannedTss: 60, plannedDistance: 30000 });
    expect(cycling.doneSec).toBe(0);
    const running = totals.find((t) => t.sport === 'RUNNING')!;
    expect(running).toMatchObject({ plannedDistance: 10000, doneDistance: 11000, doneTss: 70 });
    const swim = totals.find((t) => t.sport === 'SWIMMING')!;
    expect(swim).toMatchObject({ plannedSec: 0, doneSec: 3000, doneDistance: 25000 });
  });

  it('ignores skipped workouts and counts a completed one without activity as done', () => {
    const totals = sportTotals([
      { kind: 'scheduled', scheduled: workout({ status: 'SKIPPED' }) },
      { kind: 'scheduled', scheduled: workout({ id: 'sw-2', status: 'COMPLETED' }) },
    ]);
    expect(totals).toHaveLength(1);
    expect(totals[0]).toMatchObject({
      plannedSec: 3600,
      doneSec: 3600,
      doneTss: 60,
      doneDistance: 30000,
    });
  });

  it('counts a club session only once an activity is linked', () => {
    const club = {
      id: 'cs',
      clubId: 'c',
      clubName: 'C',
      title: 'Ride',
      scheduledAt: '2026-12-02T18:00:00',
      participantIds: [],
      joined: true,
      onWaitingList: false,
      waitingListPosition: 0,
    };
    expect(sportTotals([{ kind: 'club-session', clubSession: club }])).toEqual([]);
    const linked = sportTotals([
      { kind: 'club-session', clubSession: club, linkedSession: session() },
    ]);
    expect(linked[0]).toMatchObject({ sport: 'CYCLING', doneSec: 3000, plannedSec: 0 });
  });
});

describe('formatDistance', () => {
  it('formats kilometres, short swims in metres, nothing for zero', () => {
    expect(formatDistance(42195)).toBe('42.2 km');
    expect(formatDistance(150000)).toBe('150 km');
    expect(formatDistance(1500, 'SWIMMING')).toBe('1500 m');
    expect(formatDistance(12000, 'SWIMMING')).toBe('12.0 km');
    expect(formatDistance(0)).toBe('');
    expect(formatDistance(null)).toBe('');
  });
});

describe('toTotalsRows', () => {
  it('pairs done with planned and drops distance when there is none', () => {
    const [row] = toTotalsRows([
      {
        sport: 'CYCLING',
        plannedSec: 5400,
        plannedTss: 90,
        plannedDistance: 0,
        doneSec: 3600,
        doneTss: 61.6,
        doneDistance: 0,
      },
    ]);
    expect(row.time).toEqual({ done: '1h 00m', planned: '1h 30m' });
    expect(row.tss).toEqual({ done: '62', planned: '90' });
    expect(row.distance).toBeNull();
    expect(row.detail).toBe('62 / 90 TSS');
    expect(row.color).toBe('var(--sport-cycling)');
  });

  it('shows no planned side when nothing was planned', () => {
    const [row] = toTotalsRows([
      {
        sport: 'RUNNING',
        plannedSec: 0,
        plannedTss: 0,
        plannedDistance: 0,
        doneSec: 1800,
        doneTss: 30,
        doneDistance: 6000,
      },
    ]);
    expect(row.time.planned).toBeNull();
    expect(row.distance).toEqual({ done: '6.0 km', planned: null });
    expect(row.detail).toBe('30 TSS · 6.0 km');
  });
});
