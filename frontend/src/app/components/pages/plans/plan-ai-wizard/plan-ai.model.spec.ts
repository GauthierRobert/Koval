import { describe, expect, it } from 'vitest';
import {
  defaultAnswers,
  nextMonday,
  PlanAiAnswers,
  stepErrors,
  stepsFor,
  toRequest,
  weeksUntilRace,
} from './plan-ai.model';

// Tuesday 8 December 2026
const TODAY = new Date(2026, 11, 8);

function answers(change: Partial<PlanAiAnswers> = {}): PlanAiAnswers {
  return {
    ...defaultAnswers(TODAY),
    sport: 'CYCLING',
    goalType: 'RACE',
    level: 'INTERMEDIATE',
    raceName: 'Gent-Wevelgem cyclo',
    raceDate: '2027-03-28',
    ...change,
  };
}

describe('plan AI questionnaire', () => {
  it('starts on the next Monday', () => {
    expect(nextMonday(TODAY)).toBe('2026-12-14');
    expect(nextMonday(new Date(2026, 11, 14))).toBe('2026-12-14');
  });

  it('leaves the choices to the athlete', () => {
    const a = defaultAnswers(TODAY);
    expect(stepErrors('goal', a)).toEqual(['PLAN_AI.ERR_SPORT', 'PLAN_AI.ERR_GOAL']);
    expect(stepErrors('athlete', a)).toEqual(['PLAN_AI.ERR_LEVEL']);
  });

  it('asks about the race only for a race goal', () => {
    expect(stepsFor(answers())).toEqual(['goal', 'race', 'schedule', 'athlete', 'review']);
    expect(stepsFor(answers({ goalType: 'BASE' }))).toEqual([
      'goal',
      'schedule',
      'athlete',
      'review',
    ]);
  });

  it('puts the race in the last week', () => {
    expect(weeksUntilRace('2027-01-04', '2027-03-28')).toBe(12);
    expect(weeksUntilRace('2027-01-04', '2027-03-29')).toBe(13);
    expect(weeksUntilRace('2027-01-04', '2027-01-04')).toBe(1);
  });

  it('rejects a race outside the plan', () => {
    const inside = answers({ startDate: '2027-01-04', durationWeeks: 12 });
    expect(stepErrors('schedule', inside)).toEqual([]);
    expect(stepErrors('schedule', { ...inside, durationWeeks: 11 })).toEqual([
      'PLAN_AI.ERR_RACE_OUTSIDE',
    ]);
    expect(stepErrors('schedule', { ...inside, startDate: '2027-04-05' })).toEqual([
      'PLAN_AI.ERR_RACE_OUTSIDE',
    ]);
  });

  it('says which numbers the server would refuse, and lets the optional ones empty', () => {
    const base = answers({ goalType: 'BASE' });
    const empty = { ...base, durationWeeks: null, sessionsPerWeek: null };
    expect(stepErrors('schedule', empty)).toEqual(['PLAN_AI.ERR_WEEKS', 'PLAN_AI.ERR_SESSIONS']);
    const tooMuch = { ...base, availableWeeklyHours: 90, maxWeekdayMinutes: 5 };
    expect(stepErrors('schedule', tooMuch)).toEqual(['PLAN_AI.ERR_HOURS', 'PLAN_AI.ERR_WEEKDAY']);
    const none = { ...base, availableWeeklyHours: null, maxWeekdayMinutes: null };
    expect(stepErrors('schedule', none)).toEqual([]);
    expect(stepErrors('athlete', { ...base, yearsTraining: 2.5, currentWeeklyHours: 50 })).toEqual([
      'PLAN_AI.ERR_YEARS',
      'PLAN_AI.ERR_CURRENT_HOURS',
    ]);
  });

  it('builds the request: race fields only for a race, days in week order, focus as words', () => {
    const req = toRequest(
      answers({
        goalType: 'BASE',
        trainingDays: ['SUN', 'TUE'],
        longSessionDay: 'SAT',
        focusAreas: ['TIME_TRIAL'],
        constraints: '  ',
      }),
      'fr-BE',
    );
    expect(req.raceName).toBeNull();
    expect(req.raceDate).toBeNull();
    expect(req.trainingDays).toEqual(['TUE', 'SUN']);
    expect(req.longSessionDay).toBeNull();
    expect(req.focusAreas).toEqual(['time trial']);
    expect(req.constraints).toBeNull();
    expect(req.language).toBe('fr');
  });

  it('sends the linked goal only for a race', () => {
    expect(toRequest(answers({ goalId: 'g-1' }), 'en').goalId).toBe('g-1');
    expect(toRequest(answers({ goalId: 'g-1', goalType: 'BASE' }), 'en').goalId).toBeNull();
    expect(toRequest(answers(), 'en').goalId).toBeNull();
  });
});
