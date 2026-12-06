import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type ThresholdType =
  'FTP' | 'THRESHOLD_PACE' | 'CSS' | 'LTHR' | 'MAX_HR' | 'RESTING_HR' | 'WEIGHT_KG';

/** One dated threshold value. Session TSS is computed against the value valid on its date. */
export interface ThresholdHistoryItem {
  type: ThresholdType;
  /** W, sec/km, sec/100 m, bpm or kg; null when the value was cleared. */
  value: number | null;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  source: 'ATHLETE' | 'ONBOARDING' | 'TEST' | 'BASELINE';
  recordedAt?: string;
}

@Injectable({ providedIn: 'root' })
export class ThresholdHistoryService {
  private readonly apiUrl = `${environment.apiUrl}/api/thresholds`;
  private readonly http = inject(HttpClient);

  /** GET /api/thresholds/history — the caller's history, or a coached athlete's. */
  getHistory(athleteId?: string): Observable<ThresholdHistoryItem[]> {
    const params: Record<string, string> = athleteId ? { athleteId } : {};
    return this.http.get<ThresholdHistoryItem[]>(`${this.apiUrl}/history`, { params });
  }
}
