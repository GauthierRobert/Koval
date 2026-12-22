import type { TranslateService } from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { failureMessage, isServerDown } from './failure-message.util';

const translate = { instant: (key: string) => `[${key}]` } as unknown as TranslateService;

describe('failureMessage', () => {
  it("prefers the backend's own message", () => {
    const error = { status: 409, error: { message: 'You are already a member.' } };
    expect(failureMessage(error, translate)).toBe('You are already a member.');
  });

  it('never shows the technical message of a 404', () => {
    const error = { status: 404, error: { message: 'Training not found: 66f' } };
    expect(failureMessage(error, translate)).toBe('[COMMON.HTTP_ERRORS.NOT_FOUND]');
  });

  it('falls back to a sentence per status, in English without translations', () => {
    expect(failureMessage({ status: 503, error: {} }, null)).toContain('temporarily unavailable');
    expect(failureMessage({ status: 418 }, null)).toContain('418');
    // Not an HTTP error (a timeout, a thrown string): the server was not reached.
    expect(failureMessage('boom', null)).toContain('Unable to reach the server');
  });
});

describe('isServerDown', () => {
  it('separates "try again" from "what you sent is wrong"', () => {
    expect([0, 429, 500, 503].every((status) => isServerDown({ status }))).toBe(true);
    expect([400, 403, 404, 409].some((status) => isServerDown({ status }))).toBe(false);
  });
});
