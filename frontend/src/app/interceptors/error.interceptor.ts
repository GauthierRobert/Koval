import { HttpContext, HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { catchError, throwError } from 'rxjs';
import { ErrorToastService, ToastSeverity } from '../services/error-toast.service';
import { failureMessage } from '../utils/failure-message.util';

/**
 * Set on a request whose failure the caller handles itself (e.g. a background prefetch):
 * the error still propagates, but no toast is shown.
 */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

/** Statuses the page shows itself; every other failure of the request still gets a toast. */
export const SILENT_STATUSES = new HttpContextToken<readonly number[]>(() => []);

/** Context of a request for one item whose page has its own "not found" state. */
export const pageShowsNotFound = (): HttpContext => new HttpContext().set(SILENT_STATUSES, [404]);

/**
 * Context of a request whose failure is said in the page (`<app-load-error>`, a message beside the
 * button): no toast repeats it.
 *
 *   loadState(() => this.goals.getGoals(pageShowsFailure()), this.retry$)
 */
export const pageShowsFailure = (): HttpContext => new HttpContext().set(SILENT_ERRORS, true);

/**
 * Resolved lazily: the translation loader itself goes through HttpClient (and this interceptor), so
 * injecting TranslateService up front would be a circular dependency.
 */
function translator(injector: Injector): TranslateService | null {
  try {
    return injector.get(TranslateService);
  } catch {
    return null;
  }
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const errorToastService = inject(ErrorToastService);
  const injector = inject(Injector);

  return next(req).pipe(
    catchError((error) => {
      // Skip 401 — handled by auth interceptor
      if (
        error.status === 401 ||
        req.context.get(SILENT_ERRORS) ||
        req.context.get(SILENT_STATUSES).includes(error.status)
      ) {
        return throwError(() => error);
      }

      const message = failureMessage(error, translator(injector));
      const severity: ToastSeverity = error.status >= 500 ? 'error' : 'warning';
      errorToastService.show(message, severity);

      return throwError(() => error);
    }),
  );
};
