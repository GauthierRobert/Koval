import { EMPTY, Observable, timer } from 'rxjs';
import { catchError, expand, switchMap } from 'rxjs/operators';
import { PowerRecordsResult } from '../../../../services/analytics.service';

/** Delay between re-fetches while the backend still computes ride curves. */
export const PENDING_POLL_MS = 5000;
/** Re-fetches after the first answer before giving up (the next visit shows the rest). */
export const PENDING_POLL_MAX = 6;

/**
 * Emits the first answer, then re-fetches every {@link PENDING_POLL_MS} while rides are still
 * being analysed, so new curves appear without a reload. A re-fetch that
 * fails keeps the answer already shown.
 */
export function pollWhilePending(
  fetch: () => Observable<PowerRecordsResult>,
  delayMs = PENDING_POLL_MS,
  maxPolls = PENDING_POLL_MAX,
): Observable<PowerRecordsResult> {
  return fetch().pipe(
    expand((result, index) =>
      result.pendingSessions > 0 && index < maxPolls
        ? timer(delayMs).pipe(
            switchMap(fetch),
            catchError(() => EMPTY),
          )
        : EMPTY,
    ),
  );
}
