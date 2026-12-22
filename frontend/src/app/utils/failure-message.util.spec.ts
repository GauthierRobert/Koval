import type { TranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it } from 'vitest';
import en from '../../../public/i18n/en.json';
import fr from '../../../public/i18n/fr.json';
import { failureMessage, isServerDown } from './failure-message.util';
import { API_CODE_ALIASES, API_ERROR_PHRASES } from './server-text/api-error-phrases';

const translate = { instant: (key: string) => `[${key}]` } as unknown as TranslateService;

/** Like ngx-translate: the key itself when there is no translation. */
function translator(messages: unknown): TranslateService {
  const instant = (key: string, params: Record<string, unknown> = {}) => {
    const text = key.split('.').reduce<unknown>((at, k) => (at as never)?.[k], messages);
    if (typeof text !== 'string') return key;
    return text.replace(/{{\s*(\w+)\s*}}/g, (_, name: string) => String(params[name]));
  };
  return { instant } as unknown as TranslateService;
}
const english = translator(en);
const french = translator(fr);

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

describe('failureMessage, what the backend refused', () => {
  afterEach(() => (document.documentElement.lang = ''));

  it('has our own text for a specific code', () => {
    const error = {
      status: 400,
      error: { status: 400, code: 'ITERATION_ALREADY_OPEN', message: 'An iteration is open' },
    };
    expect(failureMessage(error, english)).toBe('A period is already running. Close it first.');
    expect(failureMessage(error, french)).toContain('déjà en cours');
  });

  it('recognises a sentence sent with a general code, with its values', () => {
    const message = "Cannot unlink Strava — it's your only login method";
    const error = { status: 403, error: { status: 403, code: 'FORBIDDEN', message } };
    expect(failureMessage(error, french)).toMatch(/^Strava est votre seul moyen de connexion/);
  });

  it('puts the sentence before a code shared by several refusals', () => {
    const refuse = (message: string) =>
      failureMessage({ status: 403, error: { code: 'CLUB_INSUFFICIENT_ROLE', message } }, english);
    expect(refuse('Admin or owner role required')).toContain('owner and the admins');
    expect(refuse('Coach, admin, or owner role required')).toContain('coaches and admins');
  });

  it('reads the { error: "sentence" } bodies of the integration endpoints', () => {
    const error = { status: 400, error: { error: 'Wahoo integration is not configured' } };
    expect(failureMessage(error, french)).toMatch(/^Wahoo ne peut pas être connecté/);
  });

  it('never shows raw English in French, nor the text of a server error in any language', () => {
    const unknown = { status: 400, error: { message: 'Something new was refused' } };
    expect(failureMessage(unknown, english)).toBe('Something new was refused');
    document.documentElement.lang = 'fr';
    expect(failureMessage(unknown, french)).toContain('n’a pas pu être acceptée');

    document.documentElement.lang = 'en';
    const crash = { status: 500, error: { code: 'INTERNAL_ERROR', message: 'NPE at line 3' } };
    expect(failureMessage(crash, english)).toBe(en.COMMON.HTTP_ERRORS.SERVER);
  });

  it('has a text in both languages for every phrase and alias', () => {
    const keys = [...API_ERROR_PHRASES.map(([, key]) => key), ...Object.values(API_CODE_ALIASES)];
    const missing = keys.filter(
      (key) => !(key in en.COMMON.API_ERRORS) || !(key in fr.COMMON.API_ERRORS),
    );
    expect(missing).toEqual([]);
  });
});

describe('isServerDown', () => {
  it('separates "try again" from "what you sent is wrong"', () => {
    expect([0, 429, 500, 503].every((status) => isServerDown({ status }))).toBe(true);
    expect([400, 403, 404, 409].some((status) => isServerDown({ status }))).toBe(false);
  });
});
