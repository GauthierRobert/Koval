import type { TranslateService } from '@ngx-translate/core';
import type { ErrorResponse } from '../models/error-response.model';
import { uiLocale } from './locale.util';
import { API_CODE_ALIASES, API_ERROR_PHRASES } from './server-text/api-error-phrases';
import { translatePhrase, translationOf } from './server-text/server-phrase';

const API_ERRORS = 'COMMON.API_ERRORS';

/** Key under `COMMON.HTTP_ERRORS` and English fallback for each status we have no better text for. */
const FALLBACK_MESSAGES: Record<number, [key: string, english: string]> = {
  0: ['NETWORK', 'Unable to reach the server. Please check your connection.'],
  400: ['REFUSED', 'This could not be accepted. Check what you entered and try again.'],
  401: ['SIGNED_OUT', 'You are no longer signed in. Sign in again.'],
  403: ['FORBIDDEN', "You don't have permission to perform this action."],
  404: ['NOT_FOUND', 'This item was not found. It may have been deleted.'],
  409: ['CONFLICT', 'Something changed in the meantime. Reload the page and try again.'],
  413: ['TOO_LARGE', 'This file is too large.'],
  422: ['REFUSED', 'This could not be accepted. Check what you entered and try again.'],
  429: ['TOO_MANY_REQUESTS', 'Too many requests. Please wait a moment and try again.'],
  500: ['SERVER', 'Something went wrong on the server. Please try again later.'],
  502: ['BAD_GATEWAY', 'The server is temporarily unavailable. Please try again later.'],
  503: ['UNAVAILABLE', 'The service is temporarily unavailable. Please try again later.'],
};

/** True when the server never judged the request: asking again may work, the input is not wrong. */
export function isServerDown(error: unknown): boolean {
  const status = statusOf(error);
  return status === 0 || status === 429 || status >= 500;
}

/**
 * Why a request failed, in plain words and in the user's language. In order: our own text for what
 * the backend refused (`COMMON.API_ERRORS`), its raw sentence when the app is in English, else a
 * sentence per status (English while the translations are not loaded, or without a translator).
 * The error toast and `<app-save-error>` both use it.
 */
export function failureMessage(error: unknown, translate: TranslateService | null): string {
  const status = statusOf(error);
  return (
    refusalMessage(status, error, translate) ??
    translationOf(translate, `COMMON.HTTP_ERRORS.${statusKey(status)}`, { status }) ??
    FALLBACK_MESSAGES[status]?.[1] ??
    `An unexpected error occurred (${status}).`
  );
}

function statusKey(status: number): string {
  return FALLBACK_MESSAGES[status]?.[0] ?? 'UNEXPECTED';
}

function refusalMessage(
  status: number,
  error: unknown,
  translate: TranslateService | null,
): string | null {
  // A 404 message is technical English ("Training not found: 66f…"): the status says it better.
  if (status === 404) return null;
  const { code, message } = readBody(error);
  // Sentences first: several refusals share one code ("Admin or owner role required").
  const known =
    (message && translatePhrase(message, API_ERROR_PHRASES, API_ERRORS, translate)) ||
    (code && translationOf(translate, `${API_ERRORS}.${API_CODE_ALIASES[code] ?? code}`));
  if (known) return known;
  // What a server error says is for developers; a refusal is readable, but always English.
  const readable = status >= 400 && status < 500 && uiLocale() === 'en-US';
  return (readable && message) || null;
}

/** The integration endpoints answer `{ error: "sentence" }`, all others an `ErrorResponse`. */
function readBody(error: unknown): { code?: string; message?: string } {
  const body = (error as { error?: Partial<ErrorResponse> | null } | null)?.error;
  if (!body || typeof body !== 'object') return {};
  // Without a `status`, `error` is the sentence; with one it is only "Bad Request".
  return { code: body.code, message: body.message || (body.status ? undefined : body.error) };
}

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : 0;
}
