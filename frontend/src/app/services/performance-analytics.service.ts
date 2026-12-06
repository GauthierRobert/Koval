import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Metric keys served by the explorer (the backend whitelist). */
export type ExplorerMetricKey =
  | 'duration'
  | 'distance'
  | 'tss'
  | 'intensityFactor'
  | 'avgHeartRate'
  | 'maxHeartRate'
  | 'avgPower'
  | 'normalizedPower'
  | 'avgCadence'
  | 'avgSpeed'
  | 'rpe'
  | 'decoupling'
  | 'workKj'
  | 'variabilityIndex'
  | 'efficiencyFactor'
  | 'best5min'
  | 'best20min'
  | 'best60min'
  | 'durability1000'
  | 'durability2000'
  | 'runEfficiency'
  | 'paceVariability'
  | 'climbPerKm';

export type ExplorerSport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';

/** One session with the metrics it has (SI units: seconds, meters, m/s, W, bpm). */
export interface ExplorerSession {
  sessionId: string;
  completedAt: string;
  sport: ExplorerSport;
  title: string | null;
  race: boolean;
  metrics: Partial<Record<ExplorerMetricKey, number>>;
}

export interface ExplorerResponse {
  from: string;
  to: string;
  metrics: ExplorerMetricKey[];
  sessions: ExplorerSession[];
  /** Rides whose profile is still being computed. */
  pendingRides: number;
}

export type ExplorerChartType = 'TREND' | 'SCATTER' | 'DISTRIBUTION';
export type RaceFilter = 'ALL' | 'RACES_ONLY' | 'WITHOUT_RACES';

export interface SavedChartRequest {
  name: string;
  chartType: ExplorerChartType;
  metric: ExplorerMetricKey;
  xMetric: ExplorerMetricKey | null;
  sports: ExplorerSport[];
  rangeDays: number;
  raceFilter: RaceFilter;
}

export interface SavedChart extends SavedChartRequest {
  id: string;
  createdAt: string;
}

export type IntensityBasis = 'POWER' | 'HEART_RATE';
export type IntensityModel = 'POLARIZED' | 'PYRAMIDAL' | 'THRESHOLD' | 'HIGH_INTENSITY';

export interface IntensityZones {
  /** Monday of the week; null for the range total. */
  weekStart: string | null;
  z1Seconds: number;
  z2Seconds: number;
  z3Seconds: number;
  sessions: number;
  model: IntensityModel | null;
  polarizationIndex: number | null;
}

export interface IntensityDistribution {
  from: string;
  to: string;
  basis: IntensityBasis;
  lowerBoundPct: number;
  upperBoundPct: number;
  total: IntensityZones;
  weeks: IntensityZones[];
  sessionsWithoutData: number;
  sessionsWithoutThreshold: number;
  pendingRides: number;
}

export interface CriticalPowerPoint {
  /** `YYYY-MM`. */
  month: string;
  windowStart: string;
  windowEnd: string;
  cp: number | null;
  wPrimeKj: number | null;
  best5min: number | null;
  best10min: number | null;
  best20min: number | null;
  ftp: number | null;
  rides: number;
}

export interface CriticalPowerHistory {
  from: string;
  to: string;
  windowDays: number;
  months: CriticalPowerPoint[];
  pendingRides: number;
}

export interface DurabilityLevel {
  afterKj: number;
  best5min: number | null;
  best20min: number | null;
  rides: number;
  drop5Pct: number | null;
  drop20Pct: number | null;
}

export interface DurabilityMonth {
  month: string;
  levels: DurabilityLevel[];
}

export interface Durability {
  from: string;
  to: string;
  levels: DurabilityLevel[];
  months: DurabilityMonth[];
  pendingRides: number;
}

/** Cross-session analytics: the metric explorer, intensity distribution and power trends. */
@Injectable({ providedIn: 'root' })
export class PerformanceAnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/analytics`;

  private range(from: string, to: string): HttpParams {
    return new HttpParams().set('from', from).set('to', to);
  }

  getExplorerSessions(from: string, to: string): Observable<ExplorerResponse> {
    return this.http.get<ExplorerResponse>(`${this.apiUrl}/explorer/sessions`, {
      params: this.range(from, to),
    });
  }

  listSavedCharts(): Observable<SavedChart[]> {
    return this.http.get<SavedChart[]>(`${this.apiUrl}/explorer/charts`);
  }

  saveChart(chart: SavedChartRequest): Observable<SavedChart> {
    return this.http.post<SavedChart>(`${this.apiUrl}/explorer/charts`, chart);
  }

  deleteChart(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/explorer/charts/${encodeURIComponent(id)}`);
  }

  getIntensityDistribution(
    from: string,
    to: string,
    basis: IntensityBasis,
  ): Observable<IntensityDistribution> {
    return this.http.get<IntensityDistribution>(`${this.apiUrl}/intensity-distribution`, {
      params: this.range(from, to).set('basis', basis),
    });
  }

  getCriticalPowerHistory(from: string, to: string): Observable<CriticalPowerHistory> {
    return this.http.get<CriticalPowerHistory>(`${this.apiUrl}/power/critical-power`, {
      params: this.range(from, to),
    });
  }

  getDurability(from: string, to: string): Observable<Durability> {
    return this.http.get<Durability>(`${this.apiUrl}/power/durability`, {
      params: this.range(from, to),
    });
  }
}
