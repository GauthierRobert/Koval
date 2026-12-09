import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ErrorToastService } from './error-toast.service';
import type { User } from './auth.service';

/** Connected apps that accept planned workouts (COROS and Polar only import activities). */
export type SyncProviderId = 'garmin' | 'wahoo' | 'suunto' | 'nolio';

export const SYNC_PROVIDER_NAMES: Record<SyncProviderId, string> = {
  garmin: 'Garmin Connect',
  wahoo: 'Wahoo',
  suunto: 'Suunto',
  nolio: 'Nolio',
};

/** Connected apps that also take a workout without a date, in their own library. */
export type LibraryProviderId = Exclude<SyncProviderId, 'nolio'>;

/** One connected app a workout can be sent to without planning it. */
export interface LibrarySendTarget {
  providerId: LibraryProviderId;
  supported: boolean;
  sentAt: string | null;
}

/**
 * The athlete's connected apps that take a workout of this sport, in menu order. Wahoo only takes
 * rides and runs; the backend re-checks everything.
 */
export function connectedSyncProviders(
  user: User | null,
  sport: string | null | undefined,
): SyncProviderId[] {
  const linked = user?.linkedAccounts;
  if (!linked) return [];
  const candidates: [SyncProviderId, boolean][] = [
    ['garmin', !!linked.garmin],
    ['wahoo', !!linked.wahoo && (sport === 'CYCLING' || sport === 'RUNNING')],
    ['suunto', !!linked.suunto],
    ['nolio', !!linked.nolioWrite],
  ];
  return candidates.filter(([, ok]) => ok).map(([id]) => id);
}

/** {@link connectedSyncProviders} that also take a workout without a date (Nolio does not). */
export function libraryProviders(
  user: User | null,
  sport: string | null | undefined,
): LibraryProviderId[] {
  return connectedSyncProviders(user, sport).filter(
    (id): id is LibraryProviderId => id !== 'nolio',
  );
}

export type WorkoutSyncStatus = 'PENDING' | 'SYNCED' | 'FAILED' | 'DELETED' | 'DELETE_FAILED';

/** One connected app and where a scheduled workout stands on it. */
export interface WorkoutSyncTarget {
  providerId: SyncProviderId;
  autoPush: boolean;
  /** False when the app cannot take this workout (e.g. a swim on Wahoo). */
  supported: boolean;
  status: WorkoutSyncStatus | null;
  error: string | null;
  lastSyncedAt: string | null;
}

/**
 * Sends a workout to the athlete's connected apps by hand: a scheduled workout on its date
 * (`/api/schedule/{id}/sync`), or a library workout without a date (`/api/trainings/{id}/send`).
 */
@Injectable({ providedIn: 'root' })
export class WorkoutSyncService {
  private http = inject(HttpClient);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private baseUrl = `${environment.apiUrl}/api/schedule`;
  private trainingsUrl = `${environment.apiUrl}/api/trainings`;

  getTargets(scheduledWorkoutId: string): Observable<WorkoutSyncTarget[]> {
    return this.http.get<WorkoutSyncTarget[]>(`${this.baseUrl}/${scheduledWorkoutId}/sync`);
  }

  send(scheduledWorkoutId: string, providerId: SyncProviderId): Observable<WorkoutSyncTarget> {
    return this.http.post<WorkoutSyncTarget>(
      `${this.baseUrl}/${scheduledWorkoutId}/sync/${providerId}`,
      {},
    );
  }

  /**
   * {@link send}, then a toast with the outcome. A refused push comes back as 200 + FAILED
   * (the backend retries it); HTTP errors are surfaced by the error interceptor.
   */
  sendAndNotify(
    scheduledWorkoutId: string,
    providerId: SyncProviderId,
  ): Observable<WorkoutSyncTarget> {
    const app = SYNC_PROVIDER_NAMES[providerId] ?? providerId;
    return this.send(scheduledWorkoutId, providerId).pipe(
      tap((result) =>
        result.status === 'SYNCED'
          ? this.toast.show(this.translate.instant('WORKOUT_SYNC.TOAST_SENT', { app }), 'success')
          : this.toast.show(
              this.translate.instant('WORKOUT_SYNC.TOAST_FAILED', {
                app,
                error: result.error ?? '',
              }),
              'warning',
            ),
      ),
    );
  }

  /**
   * Puts a workout in the app's own library (Garmin workouts, Wahoo plans, Suunto guides) without
   * planning it, then toasts the outcome. Errors are surfaced by the error interceptor.
   */
  sendToLibrary(trainingId: string, providerId: LibraryProviderId): Observable<LibrarySendTarget> {
    const app = SYNC_PROVIDER_NAMES[providerId] ?? providerId;
    return this.http
      .post<LibrarySendTarget>(`${this.trainingsUrl}/${trainingId}/send/${providerId}`, {})
      .pipe(
        tap(() =>
          this.toast.show(
            this.translate.instant('WORKOUT_SYNC.TOAST_SENT_LIBRARY', { app }),
            'success',
          ),
        ),
      );
  }
}
