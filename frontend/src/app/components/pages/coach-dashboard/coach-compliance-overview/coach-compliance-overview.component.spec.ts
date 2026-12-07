import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, skip } from 'rxjs';

import { CoachComplianceOverviewComponent } from './coach-compliance-overview.component';
import {
  AthleteCompliance,
  CoachPlanningService,
  WeeklyCompliance,
} from '../../../../services/coach-planning.service';
import {
  complianceTone,
  formatHours,
  groupByAttention,
  rosterTotals,
  shiftWeekKey,
  sortByAttention,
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

  it('formats hours with one decimal', () => {
    expect(formatHours(5400)).toBe('1.5 h');
    expect(formatHours(0)).toBe('0 h');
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
  it('splits into attention, on track and nothing due, dropping empty groups', () => {
    const sections = groupByAttention([
      row({ athleteId: 'idle', compliancePercent: null }),
      row({ athleteId: 'ok', compliancePercent: 90 }),
      row({ athleteId: 'warn', compliancePercent: 60 }),
      row({ athleteId: 'bad', compliancePercent: 10 }),
    ]);
    expect(sections.map((s) => [s.key, s.rows.map((r) => r.athleteId)])).toEqual([
      ['attention', ['bad', 'warn']],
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
    TestBed.configureTestingModule({
      imports: [CoachComplianceOverviewComponent],
      providers: [
        provideTranslateService(),
        { provide: CoachPlanningService, useValue: { getWeeklyCompliance } },
      ],
    });
    component = TestBed.createComponent(CoachComplianceOverviewComponent).componentInstance;
  });

  it('loads the current week, sorted by attention, with roster totals', async () => {
    const view = await firstValueFrom(component.view$.pipe(skip(1)));
    expect(getWeeklyCompliance).toHaveBeenCalledWith(weekStartKey(new Date()));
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

  it('emits the athlete id when a row is chosen', () => {
    const emitted: string[] = [];
    component.selectAthlete.subscribe((id) => emitted.push(id));
    component.selectAthlete.emit('late');
    expect(emitted).toEqual(['late']);
  });
});
