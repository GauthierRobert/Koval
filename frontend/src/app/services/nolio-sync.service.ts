import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { User } from './auth.service';
import { Training } from '../models/training.model';
import { ProviderSyncService } from './provider-sync.base';

export interface NolioAuthUrlResponse {
  authUrl: string;
}

export interface NolioConnectResponse {
  connected: boolean;
  nolioUserId: string;
  canPushWorkouts: boolean;
}

/**
 * Nolio linking (`GET /authorize` + `GET /callback`, which answer with the connection rather than
 * the user, so the user is reloaded afterwards), workout push and calendar auto-sync. Disconnect
 * is the shared `DELETE /api/integration/nolio`.
 */
@Injectable({ providedIn: 'root' })
export class NolioSyncService extends ProviderSyncService {
  protected readonly baseUrl = `${environment.apiUrl}/api/integration/nolio`;

  private pushingSubject = new BehaviorSubject<string | null>(null);
  pushing$ = this.pushingSubject.asObservable();

  /** Nolio's authorization page (opened by the caller in the link popup). */
  getAuthUrl(): Observable<NolioAuthUrlResponse> {
    return this.http.get<NolioAuthUrlResponse>(`${this.baseUrl}/authorize`);
  }

  /** Completes the OAuth flow from the /auth/nolio/callback popup. */
  completeOAuth(code: string, state: string): Observable<NolioConnectResponse> {
    const params = new URLSearchParams({ code, state });
    return this.withUserRefresh(
      this.http.get<NolioConnectResponse>(`${this.baseUrl}/callback?${params.toString()}`),
    );
  }

  /** Disconnects Nolio (revokes the grant on Nolio's side) and publishes the updated user. */
  disconnectWrite(): Observable<User> {
    return this.disconnect();
  }

  pushTraining(trainingId: string): Observable<Training> {
    this.pushingSubject.next(trainingId);
    return this.http.post<Training>(`${this.baseUrl}/workouts/${trainingId}/push`, {}).pipe(
      tap({
        next: () => this.pushingSubject.next(null),
        error: () => this.pushingSubject.next(null),
      }),
    );
  }

  setAutoSync(enabled: boolean): Observable<void> {
    return this.withUserRefresh(
      this.http.patch<void>(`${this.baseUrl}/settings`, { autoSyncWorkouts: enabled }),
    );
  }
}
