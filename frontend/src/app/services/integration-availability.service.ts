import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay } from 'rxjs/operators';
import { environment } from '../../environments/environment';

/** Which provider connections the server is configured for (`GET /api/integration/availability`). */
export interface IntegrationAvailability {
  strava: boolean;
  google: boolean;
  garmin: boolean;
  polar: boolean;
  coros: boolean;
  wahoo: boolean;
  suunto: boolean;
  /** Koval's shared Nolio app. Without it, Nolio still works through the user's own API app. */
  nolioSharedApp: boolean;
  /** Always false: Zwift has no public API, its workouts go through .zwo files. */
  zwiftAccount: boolean;
}

@Injectable({ providedIn: 'root' })
export class IntegrationAvailabilityService {
  private http = inject(HttpClient);

  /**
   * Fetched once per app session (server configuration does not change at runtime). `null` when
   * the request fails: the panel then offers every provider and lets the connect call report.
   */
  readonly availability$: Observable<IntegrationAvailability | null> = this.http
    .get<IntegrationAvailability>(`${environment.apiUrl}/api/integration/availability`)
    .pipe(
      catchError(() => of(null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
}
