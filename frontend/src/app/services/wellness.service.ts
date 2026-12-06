import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { toDateKey } from '../utils/date.utils';

/** Values an athlete logs for one day. Every field is optional. */
export interface WellnessEntryInput {
  hrvRmssd?: number | null;
  restingHr?: number | null;
  sleepHours?: number | null;
  /** 1-5 scales (fatigue, soreness and stress: 5 = highest). */
  sleepQuality?: number | null;
  fatigue?: number | null;
  soreness?: number | null;
  stress?: number | null;
  mood?: number | null;
  notes?: string | null;
}

export interface WellnessEntry extends WellnessEntryInput {
  id: string;
  /** yyyy-MM-dd */
  date: string;
}

export interface WellnessAverages {
  entries: number;
  hrvRmssd: number | null;
  restingHr: number | null;
  sleepHours: number | null;
  sleepQuality: number | null;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  mood: number | null;
}

export type WellnessSignal = 'GOOD' | 'CAUTION' | 'LOW';

export interface WellnessTrend {
  asOf: string;
  latest: WellnessEntry | null;
  last7: WellnessAverages;
  last28: WellnessAverages;
  hrvBaseline: number | null;
  hrvDeviationPct: number | null;
  restingHrBaseline: number | null;
  restingHrDeviation: number | null;
  signal: WellnessSignal | null;
  /** Entries of the last 28 days, oldest first. */
  entries: WellnessEntry[];
}

/** Daily wellness log (HRV, resting HR, sleep, how the athlete feels) and its trend. */
@Injectable({ providedIn: 'root' })
export class WellnessService {
  private readonly apiUrl = `${environment.apiUrl}/api/wellness`;
  private http = inject(HttpClient);

  /** Undefined until the first load settles, null when it failed. */
  private trendSubject = new BehaviorSubject<WellnessTrend | null | undefined>(undefined);
  readonly trend$ = this.trendSubject.asObservable();

  /** Fetch the caller's trend as of the local today into {@link trend$}. */
  loadTrend(): void {
    const params = new HttpParams({ fromObject: { asOf: toDateKey(new Date()) } });
    this.http
      .get<WellnessTrend>(`${this.apiUrl}/trend`, { params })
      .pipe(catchError(() => of(null)))
      .subscribe((trend) => this.trendSubject.next(trend));
  }

  /** Create or replace the entry of {@code date} (yyyy-MM-dd), then refresh the trend. */
  saveEntry(date: string, input: WellnessEntryInput): Observable<WellnessEntry> {
    return this.http
      .put<WellnessEntry>(`${this.apiUrl}/${date}`, input)
      .pipe(tap(() => this.loadTrend()));
  }

  deleteEntry(date: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${date}`).pipe(tap(() => this.loadTrend()));
  }

  listEntries(from: string, to: string): Observable<WellnessEntry[]> {
    const params = new HttpParams({ fromObject: { from, to } });
    return this.http.get<WellnessEntry[]>(this.apiUrl, { params });
  }

  /** Trend of a coached athlete. */
  getAthleteTrend(athleteId: string): Observable<WellnessTrend> {
    const id = encodeURIComponent(athleteId);
    return this.http.get<WellnessTrend>(`${this.apiUrl}/athletes/${id}/trend`);
  }
}
