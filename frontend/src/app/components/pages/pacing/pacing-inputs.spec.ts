import { describe, expect, it } from 'vitest';
import { inputProblem, PacingInputs, sameInputs } from './pacing-inputs';
import { percentOf, withTargets } from './pacing-page.helpers';

const inputs = (over: Partial<PacingInputs> = {}): PacingInputs => ({
  discipline: 'BIKE',
  profile: { ftp: 250, weightKg: 70 },
  bikeCourse: null,
  runCourse: null,
  bikeLoops: 1,
  runLoops: 1,
  targetPowerPct: null,
  targetPacePct: null,
  ...over,
});

describe('inputProblem', () => {
  it('accepts a complete bike plan, with an automatic target', () => {
    expect(inputProblem(inputs())).toBeNull();
  });

  it('names the number that is missing, only for the legs of the discipline', () => {
    expect(inputProblem(inputs({ profile: { ftp: 250 } }))).toMatchObject({
      key: 'PACING.BLOCKED_VALUE_MISSING',
      params: { field: 'PACING.FIELD_WEIGHT_LABEL' },
    });
    expect(inputProblem(inputs({ discipline: 'RUN', profile: {} }))?.params?.['field']).toBe(
      'PACING.FIELD_THRESHOLD_PACE_LABEL',
    );
  });

  it('gives the range of an impossible number, as a pace when it is one', () => {
    expect(inputProblem(inputs({ profile: { ftp: 2500, weightKg: 70 } }))).toMatchObject({
      key: 'PACING.BLOCKED_VALUE_RANGE',
      params: { min: '50', max: '600', unit: 'W' },
    });
    expect(inputProblem(inputs({ targetPowerPct: 5 }))?.params?.['min']).toBe('30');
    const run = inputs({ discipline: 'RUN', profile: { thresholdPaceSec: 20 } });
    expect(inputProblem(run)?.params).toMatchObject({ min: '2:00', max: '15:00', unit: '/km' });
  });
});

describe('sameInputs', () => {
  it('compares the values, not the objects', () => {
    expect(sameInputs(inputs(), inputs())).toBe(true);
    expect(sameInputs(inputs(), inputs({ bikeLoops: 2 }))).toBe(false);
    expect(sameInputs(inputs(), inputs({ profile: { ftp: 260, weightKg: 70 } }))).toBe(false);
    expect(sameInputs(inputs(), inputs({ profile: { ftp: 250 } }))).toBe(false);
  });
});

describe('targets', () => {
  it('turns a stored target back into the percentage of the form', () => {
    expect(percentOf(200, 250)).toBe(80);
    expect(percentOf(undefined, 250)).toBeNull();
  });

  it('sends whole watts and kilos', () => {
    const profile = withTargets({ ftp: 250.4, weightKg: 71.5 }, 80, null);
    expect(profile).toMatchObject({ ftp: 250, weightKg: 72, targetPowerWatts: 200 });
  });
});
