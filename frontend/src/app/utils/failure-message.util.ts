import type { TranslateService } from '@ngx-translate/core';
import type { ErrorResponse } from '../models/error-response.model';

/** Key under `COMMON.HTTP_ERRORS` and English fallback for each status without a body message. */
const FALLBACK_MESSAGES: Record<number, [key: string, english: string]> = {
  0: ['NETWORK', 'Unable to reach the server. Please check your connection.'],
  403: ['FORBIDDEN', "You don't have permission to perform this action."],
  404: ['NOT_FOUND', 'This item was not found. It may have been deleted.'],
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
 * Why a request failed, in plain words: the backend's own message, else a translated sentence per
 * status (English while the translations are not loaded, or without a translator). The error toast
 * and `<app-save-error>` both use it.
 */
export function failureMessage(error: unknown, translate: TranslateService | null): string {
  const status = statusOf(error);
  const body = (error as { error?: ErrorResponse | null } | null)?.error;
  // A 404 message is technical English ("Training not found: 66f…"): always the translated one.
  if (status !== 404 && body && typeof body === 'object' && body.message) return body.message;

  const [key, english] = FALLBACK_MESSAGES[status] ?? [
    'UNEXPECTED',
    `An unexpected error occurred (${status}).`,
  ];
  const fullKey = `COMMON.HTTP_ERRORS.${key}`;
  const translated: unknown = translate?.instant(fullKey, { status });
  return typeof translated === 'string' && translated !== fullKey ? translated : english;
}

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : 0;
}
