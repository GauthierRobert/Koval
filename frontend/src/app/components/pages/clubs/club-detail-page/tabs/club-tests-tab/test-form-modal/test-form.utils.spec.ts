import { describe, expect, it } from 'vitest';
import {
  CreateClubTestRequest,
  TestSegment,
} from '../../../../../../../services/club-test.service';
import { hasProblems, readableFormula, testFormProblems } from './test-form.utils';

const complete = {
  name: 'FTP check',
  description: null,
  competitionMode: false,
  rankingMetric: null,
  rankingTarget: null,
  rankingDirection: null,
  segments: [{ id: 's1', label: '20 min', durationSeconds: 1200, distanceMeters: null }],
  referenceUpdates: [{ id: 'r1', target: 'FTP', formulaExpression: '#seg_s1 * 0.95' }],
  presetId: null,
} as unknown as CreateClubTestRequest;

const problems = (change: Partial<Record<keyof CreateClubTestRequest, unknown>>) =>
  testFormProblems({ ...complete, ...change } as CreateClubTestRequest);

describe('testFormProblems', () => {
  it('accepts a complete test', () => {
    expect(hasProblems(problems({}))).toBe(false);
  });

  it('asks for a name and at least one effort', () => {
    const found = problems({ name: ' ', segments: [] });
    expect(found.name).toBe('CLUB_TESTS.HINT_NAME_REQUIRED');
    expect(found.segments).toBe('CLUB_TESTS.HINT_SEGMENT_REQUIRED');
  });

  it('points at the effort without a name or a length', () => {
    const found = problems({ segments: [{ id: 's9', label: '' }] });
    expect(found.segmentName.has('s9')).toBe(true);
    expect(found.segmentLength.has('s9')).toBe(true);
  });

  it('asks what to rank on only for a leaderboard', () => {
    expect(problems({ competitionMode: true }).metric).toBe('CLUB_TESTS.METRIC_REQUIRED');
    const ranked = { competitionMode: true, rankingMetric: 'TIME_OF_SEGMENT' };
    expect(problems(ranked).target).toBe('CLUB_TESTS.TARGET_REQUIRED');
    expect(problems({ ...ranked, rankingTarget: 's1' }).target).toBeNull();
    expect(problems({ competitionMode: true, rankingMetric: 'SUM_OF_TIMES' }).target).toBeNull();
  });

  it('asks for the formula and the name of a custom value', () => {
    const found = problems({ referenceUpdates: [{ id: 'r2', target: 'CUSTOM' }] });
    expect(found.ruleKey.has('r2')).toBe(true);
    expect(found.ruleFormula.has('r2')).toBe(true);
  });
});

describe('readableFormula', () => {
  const read = (formula: string, ...efforts: string[]) =>
    readableFormula(formula, efforts.map((id) => ({ id, label: `Effort ${id}` })) as TestSegment[]);

  it('reads the formulas of the ready-made tests', () => {
    expect(read('#round(#seg_a * 0.95)', 'a')).toBe('Effort a × 0.95');
    expect(read('#round(#secondsPerKm(#seg_a, 10000) * 1.05)', 'a')).toBe('Effort a ÷ 10 × 1.05');
    expect(read('#secondsPer100m(#seg_a - #seg_b, 200)', 'a', 'b')).toBe(
      '(Effort a − Effort b) ÷ 2',
    );
  });
});
