import { describe, expect, it } from 'vitest';
import { draftFromUser } from './threshold-draft';
import { THRESHOLD_FIELDS, thresholdProblems, usableDraft } from './threshold-problems';

const user = { ftp: 280, functionalThresholdPace: 245, lthr: 170, maxHr: 190 };
const draft = draftFromUser(user);

describe('thresholdProblems', () => {
  it('finds nothing wrong with what is saved, whatever it is', () => {
    expect(thresholdProblems(draft, user)).toEqual({});
    const odd = { ftp: 700, weightKg: 25 };
    expect(thresholdProblems(draftFromUser(odd), odd)).toEqual({});
  });

  it('refuses values no athlete has and says the range', () => {
    expect(thresholdProblems({ ...draft, ftp: 9000 }, user).ftp).toEqual({
      key: 'THRESHOLDS.OUT_OF_RANGE',
      params: { min: 50, max: 600, unit: 'W' },
    });
    expect(thresholdProblems({ ...draft, functionalThresholdPace: 60 }, user)).toEqual({
      functionalThresholdPace: {
        key: 'THRESHOLDS.OUT_OF_RANGE',
        params: { min: '2:30', max: '12:00', unit: '/km' },
      },
    });
  });

  it('tells a value that is not a number from one that is not a pace', () => {
    const problems = thresholdProblems(
      { ...draft, ftp: NaN, criticalSwimSpeed: NaN, custom: { z1: NaN, z2: NaN } },
      user,
      new Set(['z2']),
    );
    expect(problems.ftp?.key).toBe('THRESHOLDS.NUMBER_INVALID');
    expect(problems.criticalSwimSpeed?.key).toBe('THRESHOLDS.PACE_INVALID');
    expect(problems['custom:z1']?.key).toBe('THRESHOLDS.NUMBER_INVALID');
    expect(problems['custom:z2']?.key).toBe('THRESHOLDS.PACE_INVALID');
  });

  it('keeps resting < threshold ≤ max heart rate', () => {
    expect(thresholdProblems({ ...draft, maxHr: 170 }, user)).toEqual({});
    expect(thresholdProblems({ ...draft, maxHr: 165 }, user).lthr).toEqual({
      key: 'THRESHOLDS.LTHR_ABOVE_MAX',
      params: { max: 165 },
    });
    const low = { ...draft, lthr: 90, restingHr: 95 };
    expect(thresholdProblems(low, user).restingHr?.params).toEqual({ max: 90 });
  });

  it('wants the 3 min power above the 12 min one, and allows clearing', () => {
    expect(
      thresholdProblems({ ...draft, power3MinW: 300, power12MinW: 310 }, user).power3MinW?.key,
    ).toBe('THRESHOLDS.CP_TEST_INVALID');
    expect(thresholdProblems({ ...draft, ftp: null }, user)).toEqual({});
  });

  it('knows where every value is typed', () => {
    const keys = Object.keys(draft).filter((k) => k !== 'custom');
    expect(THRESHOLD_FIELDS.map((f) => f.key).sort()).toEqual(keys.sort());
  });
});

describe('usableDraft', () => {
  it('computes zones from the saved value while the typed one is wrong', () => {
    const typed = { ...draft, ftp: 9000, maxHr: 195, custom: { a: NaN } };
    const usable = usableDraft(typed, user, thresholdProblems(typed, user));
    expect(usable.ftp).toBe(280);
    expect(usable.maxHr).toBe(195);
    expect(usable.custom).toEqual({ a: null });
  });
});
