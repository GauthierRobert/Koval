import { combineLatest, MonoTypeOperatorFunction, Observable } from 'rxjs';
import { map, scan } from 'rxjs/operators';
import { LoadState } from './load-state.util';

const LOADING = { status: 'loading', data: null } as const;
const FAILED = { status: 'failed', data: null } as const;

/** Content already on screen stays there while it is refreshed, and when the refresh fails. */
export function keepLoaded<T>(): MonoTypeOperatorFunction<LoadState<T>> {
  return scan((shown, next) =>
    shown.status === 'ready' && next.status !== 'ready' ? shown : next,
  );
}

/** Transforms the data of a load, leaving "loading" and "failed" as they are. */
export function mapLoaded<T, R>(state: LoadState<T>, project: (data: T) => R): LoadState<R> {
  return state.status === 'ready' ? { status: 'ready', data: project(state.data) } : state;
}

/** Two loads one card needs together: failed as soon as one failed, ready once both are. */
export function bothLoaded<A, B>(a: LoadState<A>, b: LoadState<B>): LoadState<[A, B]> {
  if (a.status === 'failed' || b.status === 'failed') return FAILED;
  if (a.status === 'loading' || b.status === 'loading') return LOADING;
  return { status: 'ready', data: [a.data, b.data] };
}

/**
 * The load of a list a service keeps for several screens (`goals$`, `loading$`, `goalsFailed$`).
 * A list that has something in it is shown whatever the last refresh did.
 */
export function listLoadState<T>(
  list$: Observable<T[]>,
  loading$: Observable<boolean>,
  failed$: Observable<boolean>,
): Observable<LoadState<T[]>> {
  return combineLatest([list$, loading$, failed$]).pipe(
    map(([data, loading, failed]): LoadState<T[]> => {
      if (data.length) return { status: 'ready', data };
      if (failed) return FAILED;
      return loading ? LOADING : { status: 'ready', data };
    }),
  );
}
