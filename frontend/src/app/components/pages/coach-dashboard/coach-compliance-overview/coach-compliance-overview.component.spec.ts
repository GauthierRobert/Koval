import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, skip, Subject } from 'rxjs';

import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { CoachService, ScheduledWorkout } from '../../../../services/coach.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { CoachComplianceOverviewComponent } from './coach-compliance-overview.component';
import {
  AthleteCompliance,
  CoachPlanningService,
  WeeklyCompliance,
} from '../../../../services/coach-planning.service';
import {
  complianceTone,
  groupByAttention,
  notDone,
  rosterTotals,
  shiftWeekKey,
  sortByAttention,
  weekProgress,
  weekStartKey,
} from './compliance.utils';

const row = (over: Partial<AthleteCompliance>): AthleteCompliance => ({
  athleteId: 'a',
  displayName: 'A',
  planned: 4,
  plannedDurationSeconds: 14400,
  plannedTss: 240,
  completed: 2,
  completedDurationSeconds: 7200,
  completedTss: 120,
  skipped: 0,
  missed: 1,
  pending: 1,
  due: 3,
  compliancePercent: 67,
  ...over,
});

describe('compliance utils', () => {
  it('normalises any day to its Monday and shifts by weeks', () => {
    // Thursday 3 December 2026 → Monday 30 November.
    expect(weekStartKey(new Date(2026, 11, 3))).toBe('2026-11-30');
    expect(weekStartKey(new Date(2026, 11, 3), 1)).toBe('2026-12-07');
    expect(shiftWeekKey('2026-11-30', -1)).toBe('2026-11-23');
  });

  it('maps percentages to tones', () => {
    expect(complianceTone(null)).toBe('none');
    expect(complianceTone(100)).toBe('good');
    expect(complianceTone(80)).toBe('good');
    expect(complianceTone(60)).toBe('warn');
    expect(complianceTone(10)).toBe('bad');
  });

  it('says what the numbers are out of: due so far, then the whole plan', () => {
    expect(weekProgress({ completed: 5, due: 6, planned: 8 })).toEqual({
      key: 'COACH_PAGE.DONE_SO_FAR',
      params: { done: 5, due: 6, planned: 8, left: 2 },
    });
    expect(weekProgress({ completed: 5, due: 8, planned: 8 }).key).toBe('COACH_PAGE.DONE_OF');
    expect(weekProgress({ completed: 0, due: 0, planned: 3 }).key).toBe('COACH_PAGE.PLANNED_ONLY');
  });

  it('lists what did not happen: missed, skipped and past planned workouts, by date', () => {
    const w = (id: string, status: string, scheduledDate: string, isClubSession = false) =>
      ({ id, status, scheduledDate, isClubSession }) as ScheduledWorkout;
    const list = notDone(
      [
        w('skipped', 'SKIPPED', '2026-12-09'),
        w('missed', 'MISSED', '2026-12-07'),
        w('late', 'PENDING', '2026-12-08'),
        w('today', 'PENDING', '2026-12-10'),
        w('done', 'COMPLETED', '2026-12-07'),
        w('club', 'MISSED', '2026-12-07', true),
      ],
      '2026-12-10',
    );
    expect(list.map((x) => x.id)).toEqual(['missed', 'late', 'skipped']);
  });

  it('weights roster compliance by due workouts, not by athlete', () => {
    const totals = rosterTotals([
      row({ completed: 1, due: 1, compliancePercent: 100 }),
      row({ completed: 0, due: 3, missed: 3, compliancePercent: 0 }),
    ]);
    expect(totals.compliancePercent).toBe(25);
    expect(totals.missed).toBe(4);
    expect(
      rosterTotals([row({ due: 0, completed: 0, compliancePercent: null })]).compliancePercent,
    ).toBeNull();
  });

  it('lists the athletes needing attention first and nothing-due last', () => {
    const sorted = sortByAttention([
      row({ athleteId: 'none', displayName: 'Zed', compliancePercent: null }),
      row({ athleteId: 'good', displayName: 'Bea', compliancePercent: 100 }),
      row({ athleteId: 'bad', displayName: 'Cal', compliancePercent: 20 }),
    ]);
    expect(sorted.map((r) => r.athleteId)).toEqual(['bad', 'good', 'none']);
  });
});

describe('groupByAttention', () => {
  it('splits into attention, nothing planned, on track and nothing due, dropping empty groups', () => {
    const sections = groupByAttention([
      row({ athleteId: 'idle', compliancePercent: null }),
      row({ athleteId: 'empty', planned: 0, due: 0, compliancePercent: null }),
      row({ athleteId: 'ok', compliancePercent: 90 }),
      row({ athleteId: 'warn', compliancePercent: 60 }),
      row({ athleteId: 'bad', compliancePercent: 10 }),
    ]);
    expect(sections.map((s) => [s.key, s.rows.map((r) => r.athleteId)])).toEqual([
      ['attention', ['bad', 'warn']],
      ['no-plan', ['empty']],
      ['on-track', ['ok']],
      ['idle', ['idle']],
    ]);
    expect(groupByAttention([row({ compliancePercent: 100 })]).map((s) => s.key)).toEqual([
      'on-track',
    ]);
  });
});

describe('CoachComplianceOverviewComponent', () => {
  let getWeeklyCompliance: ReturnType<typeof vi.fn>;
  let getAthleteSchedule: ReturnType<typeof vi.fn>;
  let changed$: Subject<void>;
  let component: CoachComplianceOverviewComponent;

  const response = (weekStart: string): WeeklyCompliance => ({
    weekStart,
    weekEnd: weekStart,
    athletes: [
      row({ athleteId: 'ok', displayName: 'Ok', compliancePercent: 100, completed: 3, due: 3 }),
      row({ athleteId: 'late', displayName: 'Late', compliancePercent: 33, completed: 1, due: 3 }),
    ],
  });

  beforeEach(() => {
    TestBed.resetTestingModule();
    getWeeklyCompliance = vi.fn((weekStart: string) => of(response(weekStart)));
    getAthleteSchedule = vi.fn(() => of([]));
    changed$ = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [CoachComplianceOverviewComponent],
      providers: [
        provideTranslateService(),
        { provide: CoachPlanningService, useValue: { getWeeklyCompliance } },
        { provide: CoachService, useValue: { getAthleteSchedule } },
        { provide: ScheduledWorkoutActionsService, useValue: { changed$ } },
      ],
    });
    component = TestBed.createComponent(CoachComplianceOverviewComponent).componentInstance;
  });

  it('loads the current week, sorted by attention, with roster totals', async () => {
    const view = await firstValueFrom(component.view$.pipe(skip(1)));
    const [week, context] = getWeeklyCompliance.mock.calls[0];
    expect(week).toBe(weekStartKey(new Date()));
    // The page shows a failed first load itself: no toast on top.
    expect(context.get(SILENT_ERRORS)).toBe(true);
    expect(view.loading).toBe(false);
    expect(view.rows.map((r) => r.athleteId)).toEqual(['late', 'ok']);
    expect(view.totals.compliancePercent).toBe(67);
  });

  it('starts with a loading state', async () => {
    const first = await firstValueFrom(component.view$);
    expect(first.loading).toBe(true);
    expect(first.rows).toEqual([]);
  });

  it('navigates to the previous week and back to this week', async () => {
    const thisWeek = weekStartKey(new Date());
    const views: string[] = [];
    const sub = component.view$.subscribe((v) => {
      if (!v.loading) views.push(v.weekStart);
    });
    component.navigate(-1);
    component.goToThisWeek();
    sub.unsubscribe();
    expect(views).toEqual([thisWeek, shiftWeekKey(thisWeek, -1), thisWeek]);
    expect(component.isThisWeek(thisWeek)).toBe(true);
  });

  it('looks up what did not happen, only for the athletes needing attention', () => {
    getAthleteSchedule.mockReturnValue(
      of([{ id: 'w1', status: 'MISSED', scheduledDate: '2026-12-07' }]),
    );
    let behind: ReadonlyMap<string, ScheduledWorkout[]> = new Map();
    const sub = component.behind$.subscribe((b) => (behind = b));
    sub.unsubscribe();
    expect(getAthleteSchedule).toHaveBeenCalledTimes(1);
    expect(getAthleteSchedule.mock.calls[0][0]).toBe('late');
    expect(behind.get('late')?.map((w) => w.id)).toEqual(['w1']);
  });

  it('reloads the shown week, without its skeleton, when a workout changes', () => {
    const loading: boolean[] = [];
    const sub = component.view$.subscribe((v) => loading.push(v.loading));
    changed$.next();
    sub.unsubscribe();
    expect(getWeeklyCompliance).toHaveBeenCalledTimes(2);
    expect(loading).toEqual([true, false, false]);
  });

  it('emits the athlete id when a row is chosen', () => {
    const emitted: string[] = [];
    component.selectAthlete.subscribe((id) => emitted.push(id));
    component.selectAthlete.emit('late');
    expect(emitted).toEqual(['late']);
  });
});
