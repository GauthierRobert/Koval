import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';

/** Prefilled values: without them the athlete fills the fields, there is nothing to report. */
const background = () => new HttpContext().set(SILENT_ERRORS, true);

export interface AthleteProfile {
  ftp?: number;
  weightKg?: number;
  thresholdPaceSec?: number;
  swimCssSec?: number;
  fatigueResistance?: number;
  nutritionPreference?: 'GELS' | 'DRINK' | 'SOLID' | 'MIXED';
  targetPowerWatts?: number;
  targetPaceSecPerKm?: number;
  swimDistanceM?: number;
  targetSwimPaceSecPer100m?: number;
  bikeType?: 'TT' | 'ROAD_AERO' | 'ROAD';
  /** Race-day wind speed (km/h); bike only. Without a direction it counts as a wind from any direction. */
  windSpeedKmh?: number;
  /** Direction the wind blows FROM (degrees, 0 = north, 90 = east); bike only, optional. */
  windDirectionDeg?: number;
}

/** Where the pacing defaults come from (fatigue resistance from the FRI, race-day wind forecast). */
export interface PacingContext {
  fatigueResistance: number;
  fatigueResistanceSource: 'FRI' | 'DEFAULT';
  fri?: number;
  friLevel?: string;
  windSpeedKmh?: number;
  /** Mean forecast direction the wind blows FROM (degrees); absent when unknown or variable. */
  windDirectionDeg?: number;
  windSource: 'FORECAST' | 'UNAVAILABLE' | 'NONE';
  raceDate?: string;
}

export interface SegmentRange {
  start: number;
  end: number;
}

export interface PacingSegment {
  startDistance: number;
  endDistance: number;
  discipline: string;
  targetPower?: number;
  targetPace?: string;
  estimatedSpeedKmh?: number;
  estimatedSegmentTime: number;
  cumulativeFatigue: number;
  nutritionSuggestion?: string;
  gradient: number;
  elevation: number;
  /** Bike only: wind along the direction of travel (km/h), positive = headwind, negative = tailwind. */
  headwindKmh?: number;
}

export interface RouteCoordinate {
  lat: number;
  lon: number;
  elevation: number;
  distance: number;
}

export interface PacingSummary {
  totalDistance: number;
  estimatedTotalTime: number;
  averagePower?: number;
  /** Bike only: normalized power of the plan; the bike target is held as NP. */
  normalizedPower?: number;
  averagePace?: string;
  totalCalories: number;
  nutritionPlan: string;
  targetBasis?: string;
  computedTarget?: number;
  /** Bike only: distance-weighted mean head (+) / tail (-) wind over the leg (km/h). */
  averageHeadwindKmh?: number;
}

export interface PacingPlanResponse {
  bikeSegments: PacingSegment[] | null;
  runSegments: PacingSegment[] | null;
  bikeSummary: PacingSummary | null;
  runSummary: PacingSummary | null;
  swimSummary: PacingSummary | null;
  bikeRouteCoordinates: RouteCoordinate[] | null;
  runRouteCoordinates: RouteCoordinate[] | null;
}

@Injectable({ providedIn: 'root' })
export class PacingService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/api/pacing`;

  private pacingPlanSubject = new BehaviorSubject<PacingPlanResponse | null>(null);
  pacingPlan$ = this.pacingPlanSubject.asObservable();

  private loadingSubject = new BehaviorSubject<boolean>(false);
  loading$ = this.loadingSubject.asObservable();

  private errorSubject = new BehaviorSubject<string | null>(null);
  error$ = this.errorSubject.asObservable();

  generatePacingPlan(
    gpxFile: File | null,
    bikeGpxFile: File | null,
    runGpxFile: File | null,
    profile: AthleteProfile,
    discipline: string,
    bikeLoops: number,
    runLoops: number,
  ): Observable<PacingPlanResponse> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);

    const formData = new FormData();
    if (gpxFile) formData.append('gpx', gpxFile);
    if (bikeGpxFile) formData.append('bikeGpx', bikeGpxFile);
    if (runGpxFile) formData.append('runGpx', runGpxFile);
    formData.append('profile', JSON.stringify(profile));
    formData.append('discipline', discipline);
    if (bikeLoops > 1) formData.append('bikeLoops', String(bikeLoops));
    if (runLoops > 1) formData.append('runLoops', String(runLoops));

    return this.http.post<PacingPlanResponse>(`${this.apiUrl}/generate`, formData).pipe(
      tap((plan) => this.pacingPlanSubject.next(plan)),
      finalize(() => this.loadingSubject.next(false)),
    );
  }

  getDefaults(): Observable<AthleteProfile> {
    return this.http.get<AthleteProfile>(`${this.apiUrl}/defaults`, {
      context: background(),
    });
  }

  /** Fatigue-resistance default (from the FRI) and, for a dated race, the race-day wind forecast. */
  getContext(raceId?: string | null): Observable<PacingContext> {
    const params: Record<string, string> = raceId ? { raceId } : {};
    return this.http.get<PacingContext>(`${this.apiUrl}/context`, {
      params,
      context: background(),
    });
  }

  /** Shows an already computed plan (e.g. a saved one) without generating it again. */
  showPlan(plan: PacingPlanResponse): void {
    this.pacingPlanSubject.next(plan);
  }

  generateFromRace(
    raceId: string,
    profile: AthleteProfile,
    discipline: string,
    bikeLoops: number,
    runLoops: number,
  ): Observable<PacingPlanResponse> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);

    return this.http
      .post<PacingPlanResponse>(`${this.apiUrl}/generate-from-race`, {
        raceId,
        profile,
        discipline,
        bikeLoops,
        runLoops,
      })
      .pipe(
        tap((plan) => this.pacingPlanSubject.next(plan)),
        finalize(() => this.loadingSubject.next(false)),
      );
  }

  clearPlan(): void {
    this.pacingPlanSubject.next(null);
    this.errorSubject.next(null);
  }
}
