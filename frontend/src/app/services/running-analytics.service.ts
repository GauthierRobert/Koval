import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Best average pace for one duration, with the run it was set in. */
export interface PaceRecord {
  durationSeconds: number;
  speedMps: number;
  paceSecondsPerKm: number;
  distanceMeters: number;
  sessionId: string;
  sessionTitle?: string | null;
  /** `YYYY-MM-DD`. */
  date: string;
}

/** Critical speed model fitted on the 3–20 min efforts: distance = CS × time + D′. */
export interface CriticalSpeed {
  speedMps: number;
  paceSecondsPerKm: number;
  dPrimeMeters: number;
  durationsUsed: number[];
  r2: number;
}

export type RaceId = 'FIVE_K' | 'TEN_K' | 'HALF_MARATHON' | 'MARATHON';
export type PredictionConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface RacePrediction {
  race: RaceId;
  distanceMeters: number;
  timeSeconds: number;
  paceSecondsPerKm: number;
  basisDurationSeconds: number;
  basisDistanceMeters: number;
  basisDate: string;
  confidence: PredictionConfidence;
}

export interface PaceProfile {
  from: string;
  to: string;
  runCount: number;
  period: PaceRecord[];
  allTime: PaceRecord[];
  criticalSpeed: CriticalSpeed | null;
  predictions: RacePrediction[];
  thresholdPaceSecondsPerKm: number | null;
  suggestedThresholdPaceSecondsPerKm: number | null;
}

export type AerobicExclusion =
  'NO_DATA' | 'NO_HEART_RATE' | 'TOO_SHORT' | 'TOO_HARD' | 'UNSTEADY' | 'HILLY';

export interface AerobicRun {
  sessionId: string;
  title: string | null;
  date: string;
  steadySeconds: number | null;
  distanceMeters: number | null;
  avgHeartRate: number | null;
  speedMps: number | null;
  /** Meters per minute per heartbeat over the steady part. */
  efficiency: number | null;
  decouplingPct: number | null;
  included: boolean;
  exclusion: AerobicExclusion | null;
}

export interface AerobicWeek {
  weekStart: string;
  efficiency: number;
  decouplingPct: number | null;
  runs: number;
}

export interface AerobicTrendFit {
  startEfficiency: number;
  endEfficiency: number;
  changePct: number;
  spanDays: number;
  runs: number;
}

export interface AerobicTrend {
  from: string;
  to: string;
  maxHeartRate: number | null;
  heartRateCeiling: number | null;
  runs: AerobicRun[];
  weeks: AerobicWeek[];
  trend: AerobicTrendFit | null;
  typicalDecouplingPct: number | null;
}

/** Running analytics across many runs: pace profile, aerobic trend, threshold pace. */
@Injectable({ providedIn: 'root' })
export class RunningAnalyticsService {
  private readonly apiUrl = `${environment.apiUrl}/api/sessions/running`;
  private readonly http = inject(HttpClient);

  getPaceProfile(from: string, to: string): Observable<PaceProfile> {
    return this.http.get<PaceProfile>(`${this.apiUrl}/pace-profile`, {
      params: new HttpParams().set('from', from).set('to', to),
    });
  }

  getAerobicTrend(from: string, to: string): Observable<AerobicTrend> {
    return this.http.get<AerobicTrend>(`${this.apiUrl}/aerobic-trend`, {
      params: new HttpParams().set('from', from).set('to', to),
    });
  }

  /** Saves the period's critical-speed pace as the threshold pace. */
  applyThresholdPace(
    from: string,
    to: string,
  ): Observable<{ thresholdPaceSecondsPerKm: number; previousSecondsPerKm: number | null }> {
    return this.http.post<{
      thresholdPaceSecondsPerKm: number;
      previousSecondsPerKm: number | null;
    }>(`${this.apiUrl}/threshold-pace`, null, {
      params: new HttpParams().set('from', from).set('to', to),
    });
  }
}
