import { EMPTY, Observable, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';

/** A request as a screen shows it: a failed load is never the same as an empty answer. */
export type LoadState<T> =
  | { readonly status: 'loading'; readonly data: null }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'failed'; readonly data: null };

const LOADING = { status: 'loading', data: null } as const;
const FAILED = { status: 'failed', data: null } as const;

/**
 * Runs `load` now and every time `reload$` emits (a "Try again" button, a route change…).
 *
 *   private readonly retry$ = new Subject<void>();
 *   readonly goals$ = loadState(() => this.goalService.getGoals(), this.retry$);
 *
 * Template: skeleton while `loading`, `<app-load-error (retry)="retry$.next()">` when `failed`,
 * then the list or its `<app-empty-state>`.
 */
export function loadState<T>(
  load: () => Observable<T>,
  reload$: Observable<unknown> = EMPTY,
): Observable<LoadState<T>> {
  return reload$.pipe(
    startWith(null),
    switchMap(() =>
      load().pipe(
        map((data): LoadState<T> => ({ status: 'ready', data })),
        catchError(() => of<LoadState<T>>(FAILED)),
        startWith<LoadState<T>>(LOADING),
      ),
    ),
  );
}
