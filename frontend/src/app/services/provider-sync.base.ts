import { inject, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, EMPTY, Observable } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import { AuthService, User } from './auth.service';

export interface ProviderAuthUrlResponse {
  authUrl: string;
}

/** Result of a manual history import; the same shape for every connected app. */
export interface ProviderSyncResult {
  totalFetched: number;
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

/**
 * Shared plumbing for every connected app served under `/api/integration/<provider>`
 * (Strava, Nolio, COROS, Garmin, Polar, Suunto): the uniform disconnect, the history-import flag
 * and publishing the updated user to the session. New activities arrive by webhook on the
 * backend, so there is no polling here.
 */
export abstract class ProviderSyncService {
  protected readonly http = inject(HttpClient);
  protected readonly authService = inject(AuthService);
  private readonly ngZone = inject(NgZone);

  /** `${apiUrl}/api/integration/<provider>` */
  protected abstract readonly baseUrl: string;

  private readonly importingSubject = new BehaviorSubject<boolean>(false);
  readonly importing$ = this.importingSubject.asObservable();

  /** Disconnects the app (`DELETE /api/integration/<provider>`) and publishes the updated user. */
  disconnect(): Observable<User> {
    return this.withUserUpdate(this.http.delete<User>(this.baseUrl));
  }

  /** Runs a request that returns the updated user and publishes it to the session. */
  protected withUserUpdate(request$: Observable<User>): Observable<User> {
    return request$.pipe(tap((user) => this.updateUser(user)));
  }

  /** Runs a request that changes the user without returning it, then reloads the user. */
  protected withUserRefresh<T>(request$: Observable<T>): Observable<T> {
    return request$.pipe(tap(() => this.ngZone.run(() => this.authService.refreshUser())));
  }

  protected setAutoPushRequest(enabled: boolean): Observable<User> {
    return this.withUserUpdate(this.http.put<User>(`${this.baseUrl}/auto-push`, { enabled }));
  }

  /** `POST {base}/import-history[?query]`, raising `importing$` while it runs. */
  protected importHistoryRequest<T = ProviderSyncResult>(
    query?: Record<string, string | number>,
  ): Observable<T> {
    const params = query
      ? `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString()}`
      : '';
    if (this.importingSubject.value) return EMPTY; // pressed twice
    this.importingSubject.next(true);
    return this.http
      .post<T>(`${this.baseUrl}/import-history${params}`, {})
      .pipe(finalize(() => this.ngZone.run(() => this.importingSubject.next(false))));
  }

  private updateUser(user: User): void {
    this.ngZone.run(() => this.authService.updateUser(user));
  }
}

/**
 * Connected apps linked through `GET {base}/auth` + `POST {base}/callback`
 * (COROS, Garmin, Polar, Suunto).
 */
export abstract class OAuthProviderSyncService extends ProviderSyncService {
  getAuthUrl(): Observable<ProviderAuthUrlResponse> {
    return this.http.get<ProviderAuthUrlResponse>(`${this.baseUrl}/auth`);
  }

  completeOAuth(code: string, state: string): Observable<User> {
    const params = new URLSearchParams({ code, state });
    return this.withUserUpdate(
      this.http.post<User>(`${this.baseUrl}/callback?${params.toString()}`, {}),
    );
  }
}
