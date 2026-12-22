import { describe, expect, it } from 'vitest';
import { planAiFailure } from './plan-ai-failure';

const ai = (message: string) => ({
  status: 502,
  error: { status: 502, code: 'EXTERNAL_SERVICE_ERROR', message: `Plan generation: ${message}` },
});

describe('planAiFailure', () => {
  it.each([
    ['the AI declined to write this plan', 'REFUSED', 'athlete', false],
    ['the plan was too long to finish', 'TOO_LONG', 'schedule', false],
    ['the AI service did not answer', 'TIMEOUT', null, true],
    ['the answer contained no plan', 'UNUSABLE', null, true],
    ['something else', 'DOWN', null, true],
  ])('reads "%s"', (message, key, step, canRetry) => {
    expect(planAiFailure(ai(message))).toEqual({ key, step, canRetry });
  });

  it('does not offer to try again once the daily limit is reached', () => {
    expect(planAiFailure({ status: 429, error: { code: 'RATE_LIMIT_EXCEEDED' } })).toEqual({
      key: 'LIMIT',
      step: null,
      canRetry: false,
    });
  });

  it('points at the answers the server refused', () => {
    expect(planAiFailure({ status: 400, error: { code: 'RACE_AFTER_PLAN' } }).step).toBe(
      'schedule',
    );
    expect(planAiFailure({ status: 400, error: { code: 'VALIDATION' } }).key).toBe('ANSWERS');
  });

  it('says the server is down without a connection', () => {
    expect(planAiFailure({ status: 0, error: null }).key).toBe('DOWN');
    expect(planAiFailure(null).key).toBe('DOWN');
  });
});
