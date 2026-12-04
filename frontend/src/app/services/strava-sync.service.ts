import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, merge, Observable, of, Subject } from 'rxjs';
import { catchError, distinctUntilChanged, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { HistoryService } from './history.service';

export interface SyncResult {
  totalFetched: number;
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

export interface SyncStatus {
  stravaConnected: boolean;
  lastSyncAt: string | null;
  memberSince: string | null;
}

/** Lookback windows offered for the manual history import (the backend clamps to 90 days). */
export const STRAVA_IMPORT_RANGES = [7, 30, 90] as const;

@Injectable({ providedIn: 'root' })
export class StravaSyncService {
  private readonly apiUrl = `${environment.apiUrl}/api/integration/strava`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private historyService = inject(HistoryService);

  private syncingSubject = new BehaviorSubject<boolean>(false);
  syncing$ = this.syncingSubject.asObservable();

  private lastResultSubject = new BehaviorSubject<SyncResult | null>(null);
  lastResult$ = this.lastResultSubject.asObservable();

  private refreshStatus$ = new Subject<void>();

  /** Whether the signed-in user has Strava linked; follows link/unlink from Connected apps. */
  private readonly stravaLinked$ = this.authService.user$.pipe(
    map((user) => !!user?.linkedAccounts?.strava),
    distinctUntilChanged(),
  );

  /**
   * Import status (connection + last manual import), `null` when Strava is not linked.
   * Reloaded when the link changes and after each import.
   */
  readonly status$: Observable<SyncStatus | null> = merge(
    this.stravaLinked$,
    this.refreshStatus$.pipe(map(() => true)),
  ).pipe(
    switchMap((linked) =>
      linked
        ? this.getStatus().pipe(catchError(() => of(null))) // the error interceptor reports it
        : of(null),
    ),
    map((status) => (status?.stravaConnected ? status : null)),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  importHistory(days = 30): Observable<SyncResult> {
    this.syncingSubject.next(true);
    this.lastResultSubject.next(null);

    return this.http.post<SyncResult>(`${this.apiUrl}/import-history?days=${days}`, {}).pipe(
      tap({
        next: (result) => {
          this.syncingSubject.next(false);
          this.lastResultSubject.next(result);
          this.refreshStatus$.next();
          if (result.newlyImported > 0) {
            this.historyService.reload();
          }
        },
        error: () => this.syncingSubject.next(false),
      }),
    );
  }

  getStatus(): Observable<SyncStatus> {
    return this.http.get<SyncStatus>(`${this.apiUrl}/status`);
  }

  /**
   * Fetch Strava streams and build a FIT file for a session that was imported from Strava.
   * Returns the updated session with fitFileId set.
   */
  buildFit(sessionId: string): Observable<void> {
    return this.http
      .post<void>(`${this.apiUrl}/sessions/${sessionId}/build-fit`, {})
      .pipe(tap(() => this.historyService.reload()));
  }
}
