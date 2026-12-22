import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, take } from 'rxjs/operators';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export type StravaUploadOutcome =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'ALREADY_ON_STRAVA'
  | 'NOT_CONNECTED'
  | 'RECONNECT_REQUIRED'
  | 'NO_FIT'
  | 'FAILED';

export interface StravaUploadResult {
  status: StravaUploadOutcome;
  stravaActivityId: string | null;
}

/** Where the last finished ride stands on Strava, as shown in the ride summary. */
export type StravaShareStatus =
  'idle' | 'uploading' | 'uploaded' | 'processing' | 'reconnect' | 'failed';

const STATUS_BY_OUTCOME: Record<StravaUploadOutcome, StravaShareStatus> = {
  UPLOADED: 'uploaded',
  ALREADY_ON_STRAVA: 'uploaded',
  PROCESSING: 'processing',
  RECONNECT_REQUIRED: 'reconnect',
  NOT_CONNECTED: 'idle',
  NO_FIT: 'failed',
  FAILED: 'failed',
};

/**
 * Sends rides recorded in Koval (home trainer) to the athlete's Strava account. The backend
 * uploads the session's FIT file and links the Strava activity, so the Strava webhook never
 * imports the ride back as a duplicate.
 */
@Injectable({ providedIn: 'root' })
export class StravaUploadService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiUrl = `${environment.apiUrl}/api/integration/strava/sessions`;

  private readonly statusSubject = new BehaviorSubject<StravaShareStatus>('idle');
  readonly status$ = this.statusSubject.asObservable();
  private lastSessionId: string | null = null;

  get stravaLinked(): boolean {
    return !!this.auth.currentUser?.linkedAccounts?.strava;
  }

  uploadSession(sessionId: string): Observable<StravaUploadResult> {
    // The ride summary shows a failure itself, with a retry.
    const context = new HttpContext().set(SILENT_ERRORS, true);
    return this.http.post<StravaUploadResult>(
      `${this.apiUrl}/${sessionId}/upload`,
      {},
      { context },
    );
  }

  /** Uploads a just-saved ride when Strava is linked; progress is published on `status$`. */
  shareRide(sessionId: string): void {
    this.lastSessionId = sessionId;
    if (!this.stravaLinked) {
      this.statusSubject.next('idle');
      return;
    }
    this.statusSubject.next('uploading');
    this.uploadSession(sessionId)
      .pipe(
        take(1),
        map((result) => STATUS_BY_OUTCOME[result.status] ?? 'failed'),
        catchError(() => of<StravaShareStatus>('failed')),
      )
      .subscribe((status) => {
        if (this.lastSessionId === sessionId) this.statusSubject.next(status);
      });
  }

  retry(): void {
    if (this.lastSessionId && this.statusSubject.value === 'failed')
      this.shareRide(this.lastSessionId);
  }

  /** Forget the last ride (a new one starts, or its summary was closed). */
  reset(): void {
    this.lastSessionId = null;
    this.statusSubject.next('idle');
  }
}
