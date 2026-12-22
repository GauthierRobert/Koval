import { describe, expect, it } from 'vitest';
import { TrainingPlan } from '../../../models/plan.model';
import { RaceGoal } from '../../../services/race-goal.service';
import {
  buildGoalViews,
  buildSeason,
  groupByMonth,
  parseGoalDate,
  planForGoal,
  preparationProgress,
  sportIcon,
} from './goal-utils';

const TODAY = new Date(2026, 11, 4, 15, 0); // 4 Dec 2026, afternoon

function goal(id: string, priority: RaceGoal['priority'], date?: string, extra = {}): RaceGoal {
  return {
    id,
    athleteId: 'u',
    title: id,
    sport: 'CYCLING',
    priority,
    race: date ? { id: 'r-' + id, title: id, sport: 'CYCLING', scheduledDate: date } : undefined,
    ...extra,
  };
}

describe('goal-utils', () => {
  it('parses date-only strings as local midnight', () => {
    const d = parseGoalDate('2027-02-02')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2027, 1, 2, 0]);
    expect(parseGoalDate('not a date')).toBeNull();
    expect(parseGoalDate(undefined)).toBeNull();
  });

  it('sorts upcoming soonest first, undated last, then past most recent first', () => {
    const views = buildGoalViews(
      [
        goal('later', 'C', '2027-03-09'),
        goal('undated', 'C'),
        goal('old', 'B', '2026-06-01'),
        goal('soon', 'B', '2026-12-16'),
        goal('yesterday', 'A', '2026-12-03'),
        goal('today', 'C', '2026-12-04'),
      ],
      TODAY,
    );
    expect(views.map((v) => v.goal.id)).toEqual([
      'today',
      'soon',
      'later',
      'undated',
      'yesterday',
      'old',
    ]);
    expect(views.find((v) => v.goal.id === 'today')!.days).toBe(0);
    expect(views.find((v) => v.goal.id === 'yesterday')!.upcoming).toBe(false);
  });

  it('dates a goal without a race by its own target date; a race date wins', () => {
    const views = buildGoalViews(
      [
        goal('race', 'A', '2027-01-10', { targetDate: '2026-12-20' }),
        goal('own', 'B', undefined, { targetDate: '2026-12-10' }),
        goal('none', 'C'),
      ],
      TODAY,
    );
    expect(views.map((v) => v.goal.id)).toEqual(['own', 'race', 'none']);
    expect(views[0].days).toBe(6);
    expect(views[1].days).toBe(37);
    expect(views[2].date).toBeNull();
  });

  it('picks the next A race as primary, else the next race', () => {
    const withA = buildGoalViews(
      [goal('b', 'B', '2026-12-16'), goal('a', 'A', '2027-02-02')],
      TODAY,
    );
    expect(withA.filter((v) => v.isPrimary).map((v) => v.goal.id)).toEqual(['a']);

    const withoutA = buildGoalViews(
      [goal('c', 'C', '2027-03-09'), goal('b', 'B', '2026-12-16'), goal('past', 'A', '2026-01-01')],
      TODAY,
    );
    expect(withoutA.filter((v) => v.isPrimary).map((v) => v.goal.id)).toEqual(['b']);
  });

  it('groups by month with undated goals last', () => {
    const views = buildGoalViews(
      [goal('x', 'C'), goal('a', 'A', '2027-02-02'), goal('b', 'B', '2027-02-20')],
      TODAY,
    );
    const groups = groupByMonth(views);
    expect(groups.map((g) => [g.key, g.goals.length])).toEqual([
      ['2027-02', 2],
      ['tbd', 1],
    ]);
  });

  it('places dated goals on a 12-month season and counts later ones', () => {
    const views = buildGoalViews(
      [
        goal('dec', 'B', '2026-12-16'),
        goal('nov', 'C', '2027-11-30'),
        goal('next-dec', 'A', '2027-12-01'),
        goal('undated', 'C'),
      ],
      TODAY,
    );
    const season = buildSeason(views, TODAY);
    expect(season.months).toHaveLength(12);
    expect(season.months[0].isCurrent).toBe(true);
    expect(season.months[0].goals.map((v) => v.goal.id)).toEqual(['dec']);
    expect(season.months[11].goals.map((v) => v.goal.id)).toEqual(['nov']);
    expect(season.later).toBe(1);
    expect(season.markers).toHaveLength(2);
    expect(season.todayX).toBeGreaterThan(0);
    expect(season.todayX).toBeLessThan(2);
  });

  it('measures preparation from the day the goal was set', () => {
    const [view] = buildGoalViews(
      [goal('a', 'A', '2027-02-02', { createdAt: '2026-10-06T10:00:00Z' })],
      TODAY,
    );
    expect(preparationProgress(view, TODAY)).toBe(50);
    const [noCreated] = buildGoalViews([goal('b', 'A', '2027-02-02')], TODAY);
    expect(preparationProgress(noCreated, TODAY)).toBeNull();
  });

  it('finds the plan that prepares a goal, a running one first', () => {
    const race = goal('a', 'A', '2027-02-02');
    const plan = (id: string, status: TrainingPlan['status'], goalRaceId = 'a') => ({
      id,
      status,
      goalRaceId,
    });
    expect(planForGoal(race, [plan('draft', 'DRAFT'), plan('active', 'ACTIVE')])).toBe('active');
    expect(planForGoal(race, [plan('draft', 'DRAFT')])).toBe('draft');
    expect(planForGoal(race, [plan('old', 'COMPLETED'), plan('no', 'CANCELLED')])).toBeNull();
    expect(planForGoal(race, [plan('other', 'ACTIVE', 'b')])).toBeNull();
  });

  it('maps goal sports to icons', () => {
    expect(sportIcon('TRIATHLON')).toBe('BRICK');
    expect(sportIcon('RUNNING')).toBe('RUNNING');
    expect(sportIcon('OTHER')).toBe('GYM');
  });
});
