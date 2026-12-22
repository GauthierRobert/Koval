import { EMPTY, Observable, timer } from 'rxjs';
import { catchError, expand, switchMap } from 'rxjs/operators';

/** Delay between re-fetches while the backend still analyses rides. */
export const PENDING_POLL_MS = 5000;
/** Re-fetches after the first answer before giving up (the next visit shows the rest). */
export const PENDING_POLL_MAX = 6;

/**
 * Emits the first answer, then re-fetches every {@link PENDING_POLL_MS} while the answer reports
 * rides still being analysed (`pendingRides > 0`), so their data appears without a reload.
 * A re-fetch that fails keeps the answer already shown.
 */
export function pollWhileRidesPending<T extends { pendingRides: number }>(
  fetch: () => Observable<T>,
  delayMs = PENDING_POLL_MS,
  maxPolls = PENDING_POLL_MAX,
): Observable<T> {
  return fetch().pipe(
    expand((result, index) =>
      result.pendingRides > 0 && index < maxPolls
        ? timer(delayMs).pipe(
            switchMap(fetch),
            catchError(() => EMPTY),
          )
        : EMPTY,
    ),
  );
}
