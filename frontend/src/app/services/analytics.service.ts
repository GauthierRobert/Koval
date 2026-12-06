import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface VolumeEntry {
  period: string;
  totalTss: number;
  totalDurationSeconds: number;
  totalDistanceMeters: number;
  sportTss: Record<string, number>;
  sportDurationSeconds: Record<string, number>;
  sportDistanceMeters: Record<string, number>;
}

/** Duration label for power curve display */
/** Best average power for one duration, with the session and day it was set. */
export interface PowerRecord {
  durationSeconds: number;
  watts: number;
  sessionId: string;
  sessionTitle?: string | null;
  /** `YYYY-MM-DD`, missing for very old sessions. */
  date?: string | null;
}

/** Response header: rides of the range whose power curve the backend is still computing. */
export const PENDING_CURVES_HEADER = 'X-Power-Curve-Pending';

export interface PowerRecordsResult {
  records: PowerRecord[];
  pendingSessions: number;
}

export const DURATION_LABELS: Record<number, string> = {
  5: '5s',
  15: '15s',
  30: '30s',
  60: '1min',
  120: '2min',
  300: '5min',
  600: '10min',
  1200: '20min',
  1800: '30min',
  3600: '1h',
  5400: '1h30',
  7200: '2h',
};

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly apiUrl = `${environment.apiUrl}/api/sessions`;
  private http = inject(HttpClient);
  private ngZone = inject(NgZone);

  private volumeSubject = new BehaviorSubject<VolumeEntry[]>([]);
  volume$ = this.volumeSubject.asObservable();

  private loadingSubject = new BehaviorSubject<boolean>(false);
  loading$ = this.loadingSubject.asObservable();

  /** Volume per period in a date range, for callers that keep their own state. */
  getVolume(
    from: string,
    to: string,
    groupBy: 'week' | 'month' = 'week',
  ): Observable<VolumeEntry[]> {
    const params = new HttpParams().set('from', from).set('to', to).set('groupBy', groupBy);
    return this.http.get<VolumeEntry[]>(`${this.apiUrl}/volume`, { params });
  }

  /** Loads volume into {@link volume$}; {@link loading$} is true until the request settles. */
  loadVolume(from: string, to: string, groupBy: 'week' | 'month' = 'week'): void {
    this.loadingSubject.next(true);
    this.getVolume(from, to, groupBy).subscribe({
      next: (data) =>
        this.ngZone.run(() => {
          this.volumeSubject.next(data);
          this.loadingSubject.next(false);
        }),
      error: () => this.ngZone.run(() => this.loadingSubject.next(false)),
    });
  }

  /**
   * Best power per duration in a date range, each with the session it was set in.
   * Pass `from = null` for all time (from the athlete's first session).
   */
  getPowerRecords(from: string | null, to: string): Observable<PowerRecord[]> {
    return this.getPowerRecordsWithStatus(from, to).pipe(map((r) => r.records));
  }

  /**
   * {@link getPowerRecords} plus how many rides still have their curve computed by the
   * backend: while `pendingSessions > 0` the records may still rise.
   */
  getPowerRecordsWithStatus(from: string | null, to: string): Observable<PowerRecordsResult> {
    let params = new HttpParams().set('to', to);
    if (from) params = params.set('from', from);
    return this.http
      .get<PowerRecord[]>(`${this.apiUrl}/power-records`, { params, observe: 'response' })
      .pipe(
        map((res) => ({
          records: res.body ?? [],
          pendingSessions: Number(res.headers.get(PENDING_CURVES_HEADER)) || 0,
        })),
      );
  }

  /**
   * Fetch the mean-maximal power curve for a single session. The backend computes the curve
   * once from the stored FIT file and serves it from cache thereafter; the response carries
   * a 30-day private Cache-Control so subsequent visits hit the browser cache directly.
   * Returns an empty object for non-cycling sessions or sessions without power data.
   */
  getSessionPowerCurve(sessionId: string): Observable<Record<number, number>> {
    return this.http.get<Record<number, number>>(`${this.apiUrl}/${sessionId}/power-curve`);
  }
}
