import { inject, Injectable, signal } from '@angular/core';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  finalize,
  map,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs/operators';
import { HistoryService, LinkCandidate, SavedSession } from '../../../../services/history.service';
import { PlanLinkToasts } from './plan-link-toasts.service';
import { loadState, LoadState } from '../../../../utils/load-state.util';

/**
 * "Which planned workout was this?" for one activity: the candidates, the chosen one, and saving
 * the answer. Shared by the dialog and the panel of the analysis page, each providing its own.
 */
@Injectable()
export class PlanLinkStore {
  private readonly history = inject(HistoryService);
  private readonly toasts = inject(PlanLinkToasts);
  private readonly session = new BehaviorSubject<SavedSession | null>(null);
  private readonly retry$ = new Subject<void>();

  readonly selectedId = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly saveError = signal<unknown>(null);

  readonly state$: Observable<LoadState<LinkCandidate[]> | null> = this.session.pipe(
    distinctUntilChanged((a, b) => a?.id === b?.id),
    switchMap((s) => (s ? loadState(() => this.candidates(s), this.retry$) : of(null))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** The activity to link; null when nothing is asked. */
  open(session: SavedSession | null): void {
    if (session?.id !== this.session.value?.id) {
      this.selectedId.set(null);
      this.saveError.set(null);
    }
    this.session.next(session);
  }

  retry(): void {
    this.retry$.next();
  }

  /** Links the activity to the chosen workout and emits the workout's id. */
  link(): Observable<string> {
    const id = this.selectedId();
    return this.save((session) =>
      id
        ? this.history.linkToScheduledWorkout(session, id).pipe(
            tap(() => this.toasts.linked(session)),
            map(() => id),
          )
        : throwError(() => new Error('No workout chosen')),
    );
  }

  markUnplanned(): Observable<unknown> {
    return this.save((session) => this.history.markUnplanned(session));
  }

  private save<T>(request: (sessionId: string) => Observable<T>): Observable<T> {
    const session = this.session.value;
    if (!session || this.submitting()) return throwError(() => new Error('Nothing to save'));
    this.submitting.set(true);
    this.saveError.set(null);
    return request(session.id).pipe(
      catchError((err) => {
        this.saveError.set(err);
        return throwError(() => err);
      }),
      finalize(() => this.submitting.set(false)),
    );
  }

  private candidates(session: SavedSession): Observable<LinkCandidate[]> {
    return this.history.getLinkCandidates(session.id).pipe(
      tap((list) => {
        const suggested = list.find(
          (c) => c.scheduledWorkoutId === session.suggestedScheduledWorkoutId,
        );
        this.selectedId.set((suggested ?? list[0])?.scheduledWorkoutId ?? null);
      }),
    );
  }
}

/** From this score the backend links an activity on its own (`AUTO_LINK_THRESHOLD`). */
const GOOD_MATCH = 60;

/** Duration score of a length within 20 % of the plan; less than that is not worth saying. */
const SAME_LENGTH = 25;

/** The backend's score in words. */
export function matchLabelKey(c: LinkCandidate): string {
  return c.totalScore >= GOOD_MATCH
    ? 'WORKOUT_HISTORY.LINK_MATCH_GOOD'
    : 'WORKOUT_HISTORY.LINK_MATCH_POSSIBLE';
}

/** What the activity and the planned workout have in common (candidates always share the sport). */
export function matchReasonKeys(c: LinkCandidate): string[] {
  return [
    c.dateScore > 0 && 'WORKOUT_HISTORY.LINK_REASON_DAY',
    c.durationScore >= SAME_LENGTH && 'WORKOUT_HISTORY.LINK_REASON_DURATION',
    c.titleScore > 0 && 'WORKOUT_HISTORY.LINK_REASON_TITLE',
  ].filter((key): key is string => !!key);
}
