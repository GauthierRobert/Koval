import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { from, Observable, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import {
  computeIF as _computeIF,
  computeTss as _computeTss,
  computeTssFromRpe as _computeTssFromRpe,
  findPeakForm as _findPeakForm,
  projectPmc as _projectPmc,
  projectPmcFromSchedule as _projectPmcFromSchedule,
} from './training-math.util';

// Type-only: the parser itself is loaded on demand in `parseFitFile`, so it stays out of the
// initial bundle (this service is reached from the app shell).
import type FitParser from 'fit-file-parser';

/**
 * Local shim of `fit-file-parser`'s output. The library doesn't re-export
 * `ParsedFit` from its entry, so we declare the subset we actually read.
 */
type ParsedFitData = Parameters<Parameters<FitParser['parse']>[1]>[1];
type RawFitRecord = NonNullable<NonNullable<ParsedFitData>['records']>[number];
type RawFitLap = NonNullable<NonNullable<ParsedFitData>['laps']>[number];

/** The library's event types narrow too aggressively — some FIT files emit numeric
 * codes for `event`/`event_type` rather than the string enums in the .d.ts. */
interface RawFitEvent {
  event?: string | number;
  event_type?: string | number;
  timestamp?: string | number | Date;
}

export interface PmcDataPoint {
  date: string;
  ctl: number;
  atl: number;
  tsb: number;
  dailyTss: number;
  sportTss?: Record<string, number>;
  /** Today's still-pending scheduled TSS per sport, rendered in the scheduled (semi-transparent, dashed) style. */
  scheduledSportTss?: Record<string, number>;
  predicted: boolean;
}

/** Sessions feeding the PMC; ALL includes brick sessions. */
export type PmcSport = 'ALL' | 'CYCLING' | 'RUNNING' | 'SWIMMING';

export interface PmcOptions {
  sport?: PmcSport;
  /** Predicted days appended after `to` (backend caps at 180). */
  forecastDays?: number;
}

/** Query params for the PMC endpoints; defaults (ALL, no forecast) are left out. */
export function pmcParams(from: string, to: string, options: PmcOptions): Record<string, string> {
  const params: Record<string, string> = { from, to };
  if (options.sport && options.sport !== 'ALL') params['sport'] = options.sport;
  if (options.forecastDays) params['forecastDays'] = String(options.forecastDays);
  return params;
}

export interface FitRecord {
  timestamp: number;
  power: number;
  heartRate: number;
  cadence: number;
  speed: number;
  distance: number;
  elevation?: number;
  /** GPS latitude in decimal degrees, when the FIT carries a position track. */
  lat?: number;
  /** GPS longitude in decimal degrees, when the FIT carries a position track. */
  lng?: number;
}

export interface FitTimerEvent {
  timestamp: number;
  type: 'stop' | 'start';
}

export interface FitLap {
  startTimeSeconds: number;
  totalTimerSeconds: number;
  totalDistanceMeters: number;
  avgHeartRate: number;
  avgCadence: number;
  avgPower: number;
  numLengths: number;
  swimStroke?: string;
}

export interface FitParseResult {
  records: FitRecord[];
  timerEvents: FitTimerEvent[];
  laps: FitLap[];
  totalTimerTime: number;
  totalElapsedTime: number;
}

/** Parsed rides kept in memory: a long ride is ~10k records, so keep only the last few viewed. */
const FIT_RECORDS_CACHE_SIZE = 5;

@Injectable({ providedIn: 'root' })
export class MetricsService {
  private readonly apiUrl = `${environment.apiUrl}/api`;
  private http = inject(HttpClient);
  private fitRecordsCache = new Map<string, Observable<FitRecord[]>>();

  // ── TSS / IF computation (delegated to training-math.util) ───────────────

  computeIF(avgPower: number, ftp: number): number {
    return _computeIF(avgPower, ftp);
  }

  computeTss(durationSeconds: number, avgPower: number, ftp: number): number {
    return _computeTss(durationSeconds, avgPower, ftp);
  }

  computeTssFromRpe(durationSeconds: number, rpe: number): number {
    return _computeTssFromRpe(durationSeconds, rpe);
  }

  // ── PMC HTTP calls ────────────────────────────────────────────────────────

  /**
   * PMC from completed sessions (swimming included), optionally for one sport and followed by
   * `forecastDays` backend-predicted points (`predicted: true`) from pending scheduled workouts.
   */
  getPmc(from: string, to: string, options: PmcOptions = {}): Observable<PmcDataPoint[]> {
    return this.http.get<PmcDataPoint[]>(`${this.apiUrl}/sessions/pmc`, {
      params: pmcParams(from, to, options),
    });
  }

  getAthletePmc(
    athleteId: string,
    from: string,
    to: string,
    options: PmcOptions = {},
  ): Observable<PmcDataPoint[]> {
    return this.http.get<PmcDataPoint[]>(`${this.apiUrl}/coach/athletes/${athleteId}/pmc`, {
      params: pmcParams(from, to, options),
    });
  }

  // ── PMC projection (delegated to training-math.util) ─────────────────────

  projectPmc(realData: PmcDataPoint[], dailyTss: number, days: number): PmcDataPoint[] {
    return _projectPmc(realData, dailyTss, days);
  }

  findPeakForm(data: PmcDataPoint[]): { date: string; tsb: number } | null {
    return _findPeakForm(data);
  }

  projectPmcFromSchedule(
    realData: PmcDataPoint[],
    scheduledTss: Map<string, Record<string, number>>,
    days: number,
  ): PmcDataPoint[] {
    return _projectPmcFromSchedule(realData, scheduledTss, days);
  }

  // ── FIT binary upload / download ──────────────────────────────────────────

  uploadFit(sessionId: string, buffer: ArrayBuffer): Observable<void> {
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    const form = new FormData();
    form.append('file', blob, sessionId + '.fit');
    return this.http.post<void>(`${this.apiUrl}/sessions/${sessionId}/fit`, form);
  }

  downloadStoredFit(sessionId: string): Observable<ArrayBuffer> {
    return this.http.get(`${this.apiUrl}/sessions/${sessionId}/fit`, {
      responseType: 'arraybuffer',
    });
  }

  getCachedFitRecords(sessionId: string): Observable<FitRecord[]> {
    let entry = this.fitRecordsCache.get(sessionId);
    if (entry) {
      // Re-insert so the Map's insertion order tracks recency (least recently used first).
      this.fitRecordsCache.delete(sessionId);
      this.fitRecordsCache.set(sessionId, entry);
    } else {
      entry = this.downloadStoredFit(sessionId).pipe(
        switchMap((buffer) => from(this.parseFitFile(buffer))),
        map((result) => result.records),
        // Never cache a failure: evict so the next caller retries the download.
        catchError((err) => {
          this.fitRecordsCache.delete(sessionId);
          return throwError(() => err);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.fitRecordsCache.set(sessionId, entry);
      if (this.fitRecordsCache.size > FIT_RECORDS_CACHE_SIZE) {
        this.fitRecordsCache.delete(this.fitRecordsCache.keys().next().value!);
      }
    }
    return entry;
  }

  // ── FIT time-series parse ─────────────────────────────────────────────────

  parseFitTimeSeries(buffer: ArrayBuffer): Promise<FitRecord[]> {
    return this.parseFitFile(buffer).then((r) => r.records);
  }

  async parseFitFile(buffer: ArrayBuffer): Promise<FitParseResult> {
    const { default: FitParserImpl } = await import('fit-file-parser');
    return new Promise((resolve, reject) => {
      const parser: FitParser = new FitParserImpl({ force: true, mode: 'list' });
      parser.parse(buffer, (error, data) => {
        if (error || !data) {
          reject(new Error(error || 'Empty FIT parse result'));
          return;
        }
        const records: FitRecord[] = (data.records || []).map((r: RawFitRecord) => ({
          timestamp: r.timestamp ? Math.round(new Date(r.timestamp).getTime() / 1000) : 0,
          power: Math.round(r.power || 0),
          heartRate: Math.round(r.heart_rate || 0),
          cadence: Math.round(r.cadence || 0),
          // Recent watches (most Garmin/COROS runs) write only enhanced_speed: no pace without it.
          speed: r.enhanced_speed || r.speed || 0,
          distance: r.distance || 0,
          elevation: r.enhanced_altitude ?? r.altitude ?? undefined,
          lat: r.position_lat ?? undefined,
          lng: r.position_long ?? undefined,
        }));

        const rawEvents: RawFitEvent[] = (data.events || []) as RawFitEvent[];
        const timerEvents: FitTimerEvent[] = [];
        for (const e of rawEvents) {
          if (e.event !== 'timer' && e.event !== 0) continue;
          const ts = e.timestamp ? Math.round(new Date(e.timestamp).getTime() / 1000) : 0;
          if (!ts) continue;
          const et = e.event_type;
          if (et === 'stop_all' || et === 'stop' || et === 4 || et === 1) {
            timerEvents.push({ timestamp: ts, type: 'stop' });
          } else if (et === 'start' || et === 0) {
            timerEvents.push({ timestamp: ts, type: 'start' });
          }
        }
        timerEvents.sort((a, b) => a.timestamp - b.timestamp);

        if (rawEvents.length > 0 && timerEvents.length === 0) {
          console.warn(
            'FIT file has events but no timer events were parsed. Event sample:',
            rawEvents[0],
          );
        }

        const laps: FitLap[] = (data.laps || []).map((l: RawFitLap) => ({
          startTimeSeconds: l.start_time ? Math.round(new Date(l.start_time).getTime() / 1000) : 0,
          totalTimerSeconds: Math.round(l.total_timer_time || l.total_elapsed_time || 0),
          totalDistanceMeters: Math.round(l.total_distance || 0),
          avgHeartRate: Math.round(l.avg_heart_rate || 0),
          avgCadence: Math.round(l.avg_cadence || 0),
          avgPower: Math.round(l.avg_power || 0),
          numLengths: Math.round(l.num_lengths || 0),
          swimStroke: l.swim_stroke ? String(l.swim_stroke) : undefined,
        }));

        const session = data.sessions?.[0];
        const totalTimerTime = Math.round(session?.total_timer_time || 0);
        const totalElapsedTime = Math.round(session?.total_elapsed_time || 0);

        resolve({ records, timerEvents, laps, totalTimerTime, totalElapsedTime });
      });
    });
  }
}
