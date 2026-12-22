import { describe, expect, it } from 'vitest';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { LoadState } from './load-state.util';
import { bothLoaded, keepLoaded, listLoadState, mapLoaded } from './load-state-ops.util';

const loading = { status: 'loading', data: null } as const;
const failed = { status: 'failed', data: null } as const;
const ready = <T>(data: T): LoadState<T> => ({ status: 'ready', data });

describe('keepLoaded', () => {
  it('keeps the content while it is refreshed and when the refresh fails', () => {
    const seen: LoadState<number>[] = [];
    const states: LoadState<number>[] = [loading, ready(1), loading, failed, loading, ready(2)];
    of(...states)
      .pipe(keepLoaded())
      .subscribe((s) => seen.push(s));
    expect(seen).toEqual([loading, ready(1), ready(1), ready(1), ready(1), ready(2)]);
  });

  it('goes back to loading when a failed first load is tried again', () => {
    const source$ = new Subject<LoadState<number>>();
    const seen: string[] = [];
    source$.pipe(keepLoaded()).subscribe((s) => seen.push(s.status));
    source$.next(loading);
    source$.next(failed);
    source$.next(loading);
    source$.next(ready(1));
    expect(seen).toEqual(['loading', 'failed', 'loading', 'ready']);
  });
});

describe('mapLoaded', () => {
  it('only transforms loaded data', () => {
    expect(mapLoaded(ready(2), (n) => n * 2)).toEqual(ready(4));
    expect(mapLoaded(failed as LoadState<number>, (n) => n * 2)).toBe(failed);
  });
});

describe('bothLoaded', () => {
  it('fails as soon as one failed, and waits for both otherwise', () => {
    expect(bothLoaded(ready(1), ready('a'))).toEqual(ready([1, 'a']));
    expect(bothLoaded(ready(1), loading)).toEqual(loading);
    expect(bothLoaded(loading, failed)).toEqual(failed);
  });
});

describe('listLoadState', () => {
  it('tells an empty list from one that is loading or failed, and keeps loaded items', () => {
    const list$ = new BehaviorSubject<number[]>([]);
    const loading$ = new BehaviorSubject(true);
    const failed$ = new BehaviorSubject(false);
    let state: LoadState<number[]> | undefined;
    listLoadState(list$, loading$, failed$).subscribe((s) => (state = s));
    expect(state).toEqual(loading);

    loading$.next(false);
    expect(state).toEqual(ready([]));

    failed$.next(true);
    expect(state).toEqual(failed);

    list$.next([1]);
    expect(state).toEqual(ready([1]));
  });
});
