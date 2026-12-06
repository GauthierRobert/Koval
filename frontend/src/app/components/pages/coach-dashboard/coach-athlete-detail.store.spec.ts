import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';

import { CoachAthleteDetailStore } from './coach-athlete-detail.store';
import { CoachService } from '../../../services/coach.service';
import { MetricsService } from '../../../services/metrics.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { User } from '../../../services/auth.service';
import { getMondayOfWeek, toDateKey } from './coach-dashboard.utils';

const athlete = { id: 'ath-1', displayName: 'Ann' } as unknown as User;

describe('CoachAthleteDetailStore', () => {
  let store: CoachAthleteDetailStore;
  let coach: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    coach = {
      getAthleteSchedule: vi.fn(() => of([])),
      getAthleteSessions: vi.fn(() => of([{ id: 's1' }])),
      getAthletePmc: vi.fn(() => of([])),
      getAthleteVolume: vi.fn(() => of([])),
      getSessionById: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        CoachAthleteDetailStore,
        { provide: CoachService, useValue: coach },
        { provide: MetricsService, useValue: { projectPmcFromSchedule: vi.fn(() => []) } },
        { provide: RaceGoalService, useValue: { getAthleteGoals: vi.fn(() => of([])) } },
      ],
    });
    store = TestBed.inject(CoachAthleteDetailStore);
  });

  it('does not load a schedule before an athlete is selected', () => {
    store.reloadSchedule();
    expect(coach['getAthleteSchedule']).not.toHaveBeenCalled();
  });

  it('selecting an athlete loads the current week and their data', async () => {
    store.select(athlete);
    expect(store.selectedAthlete).toBe(athlete);
    const monday = toDateKey(getMondayOfWeek(new Date()));
    expect(coach['getAthleteSchedule'].mock.calls[0][1]).toBe(monday);
    expect(coach['getAthleteSessions']).toHaveBeenCalledWith('ath-1');
    expect(coach['getAthletePmc']).toHaveBeenCalled();
    expect(coach['getAthleteVolume']).toHaveBeenCalled();
    expect(await firstValueFrom(store.sessions$)).toHaveLength(1);
  });

  it('moves the displayed week and reloads it', async () => {
    store.select(athlete);
    const before = await firstValueFrom(store.scheduleWeek$);
    store.navigateWeek(1);
    const after = await firstValueFrom(store.scheduleWeek$);
    expect(after.start.getTime() - before.start.getTime()).toBeGreaterThan(6 * 86_400_000);
    expect(after.start).not.toBe(before.start);
    expect(after.label).toBeTruthy();
    const lastCall = coach['getAthleteSchedule'].mock.calls.at(-1)!;
    expect(lastCall[1]).toBe(toDateKey(after.start));
  });

  it('flags a session load failure', async () => {
    coach['getAthleteSessions'].mockReturnValue(throwError(() => new Error('x')));
    store.select(athlete);
    expect(await firstValueFrom(store.sessionsError$)).toBe(true);
    expect(await firstValueFrom(store.sessions$)).toEqual([]);
  });

  it('a new selection closes the opened session', async () => {
    store.select(athlete);
    store.closeSession();
    expect(await firstValueFrom(store.openedSession$)).toBeNull();
  });
});
