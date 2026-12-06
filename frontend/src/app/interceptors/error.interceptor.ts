import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { catchError, throwError } from 'rxjs';
import { ErrorToastService, ToastSeverity } from '../services/error-toast.service';
import { ErrorResponse } from '../models/error-response.model';

/** Key under `COMMON.HTTP_ERRORS` and English fallback for each status without a body message. */
const FALLBACK_MESSAGES: Record<number, [key: string, english: string]> = {
  0: ['NETWORK', 'Unable to reach the server. Please check your connection.'],
  403: ['FORBIDDEN', "You don't have permission to perform this action."],
  404: ['NOT_FOUND', 'The requested resource was not found.'],
  429: ['TOO_MANY_REQUESTS', 'Too many requests. Please wait a moment and try again.'],
  500: ['SERVER', 'Something went wrong on the server. Please try again later.'],
  502: ['BAD_GATEWAY', 'The server is temporarily unavailable. Please try again later.'],
  503: ['UNAVAILABLE', 'The service is temporarily unavailable. Please try again later.'],
};

/**
 * Set on a request whose failure the caller handles itself (e.g. a background prefetch):
 * the error still propagates, but no toast is shown.
 */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

/** Translated fallback message; English when the translations are not loaded yet. */
function fallbackMessage(injector: Injector, status: number): string {
  const [key, english] = FALLBACK_MESSAGES[status] ?? [
    'UNEXPECTED',
    `An unexpected error occurred (${status}).`,
  ];
  const fullKey = `COMMON.HTTP_ERRORS.${key}`;
  // Resolved lazily: the translation loader itself goes through HttpClient (and this interceptor),
  // so injecting TranslateService up front would be a circular dependency.
  let translated: unknown;
  try {
    translated = injector.get(TranslateService).instant(fullKey, { status });
  } catch {
    return english;
  }
  return typeof translated === 'string' && translated !== fullKey ? translated : english;
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const errorToastService = inject(ErrorToastService);
  const injector = inject(Injector);

  return next(req).pipe(
    catchError((error) => {
      // Skip 401 — handled by auth interceptor
      if (error.status === 401 || req.context.get(SILENT_ERRORS)) {
        return throwError(() => error);
      }

      // Prefer the backend ErrorResponse message, else a translated fallback per status
      const body = error.error as ErrorResponse | null;
      const message =
        body && typeof body === 'object' && body.message
          ? body.message
          : fallbackMessage(injector, error.status);

      const severity: ToastSeverity = error.status >= 500 ? 'error' : 'warning';
      errorToastService.show(message, severity);

      return throwError(() => error);
    }),
  );
};
