import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';
import { Race, RaceService } from '../../../services/race.service';

export interface LinkedRaceContext {
  /** `gone`: the race was deleted, asking again cannot help. */
  status: 'loading' | 'ready' | 'failed' | 'gone';
  race: Race | null;
  goalId: string | null;
}

const noRace = (status: LinkedRaceContext['status']): LinkedRaceContext => ({
  status,
  race: null,
  goalId: null,
});

/**
 * The race a pacing plan is made for, named in the page address (`?raceId=…&goalId=…`). Provided
 * by the pacing page.
 */
@Injectable()
export class LinkedRaceStore {
  private readonly route = inject(ActivatedRoute);
  private readonly raceService = inject(RaceService);
  private readonly retry$ = new BehaviorSubject<void>(undefined);

  readonly context$: Observable<LinkedRaceContext> = combineLatest([
    this.route.queryParamMap,
    this.retry$,
  ]).pipe(
    map(([params]) => ({ raceId: params.get('raceId'), goalId: params.get('goalId') })),
    switchMap(({ raceId, goalId }) =>
      raceId
        ? this.raceService.getRace(raceId, true).pipe(
            map((race): LinkedRaceContext => ({ status: 'ready', race, goalId })),
            // The page says so; the athlete can also go on with their own course files.
            catchError((error: HttpErrorResponse) =>
              of(noRace(error.status === 404 ? 'gone' : 'failed')),
            ),
            startWith(noRace('loading')),
          )
        : of(noRace('ready')),
    ),
    shareReplay({ bufferSize: 1, refCount: false }),
  );
  readonly race$ = this.context$.pipe(map((ctx) => ctx.race));
  readonly status$ = this.context$.pipe(map((ctx) => ctx.status));

  retry(): void {
    this.retry$.next();
  }
}
