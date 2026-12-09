import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ErrorToastService } from './error-toast.service';

/** Connected apps that accept planned workouts (COROS and Polar only import activities). */
export type SyncProviderId = 'garmin' | 'wahoo' | 'suunto' | 'nolio';

export const SYNC_PROVIDER_NAMES: Record<SyncProviderId, string> = {
  garmin: 'Garmin Connect',
  wahoo: 'Wahoo',
  suunto: 'Suunto',
  nolio: 'Nolio',
};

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

/** Sends a scheduled workout to the athlete's connected apps by hand (`/api/schedule/{id}/sync`). */
@Injectable({ providedIn: 'root' })
export class WorkoutSyncService {
  private http = inject(HttpClient);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private baseUrl = `${environment.apiUrl}/api/schedule`;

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
}
