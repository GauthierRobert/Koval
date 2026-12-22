import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, from, Observable, of, Subject } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import { SavedSession } from '../../../services/history.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { AuthService } from '../../../services/auth.service';
import { FitLap, FitRecord, MetricsService } from '../../../services/metrics.service';
import { BlockSummary } from '../../../services/workout-execution.service';
import { lapsToBlockSummaries, stripPauses } from './session-analysis.utils';
import { buildSessionSeries, SessionSeries } from './analysis/series';
import { computeDecouplingAnalysis, DecouplingAnalysis } from './analysis/decoupling';
import { Climb, findClimbs } from './analysis/climbs';
import {
  CadenceDistribution,
  computeCadenceDistribution,
  computeQuadrants,
  computePowerCurve,
  computeWPrimeBalance,
  MmpPoint,
  QuadrantAnalysis,
  WPrimeBalance,
} from './analysis/power';
import {
  BestEffort,
  computeBestEfforts,
  computeSessionOverview,
  SessionOverview,
} from './analysis/overview';

export interface FitState {
  loading: boolean;
  error: boolean;
  records: FitRecord[];
  laps: FitLap[];
  movingTime: number;
  /** True when the records carry a GPS track — gates the route map. */
  hasGps: boolean;
}

const EMPTY_FIT: FitState = {
  loading: false,
  error: false,
  records: [],
  laps: [],
  movingTime: 0,
  hasGps: false,
};

/**
 * Data behind the session analysis page, one instance per page: downloads and parses the FIT,
 * then derives every analysis the page shows (series for the timeline, best efforts,
 * decoupling, climbs, W′ balance, pedalling quadrants, cadence). Zone-dependent streams live
 * in {@link SessionZonesStore}.
 */
@Injectable()
export class SessionAnalysisStore {
  private readonly auth = inject(AuthService);
  private readonly metrics = inject(MetricsService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly retryFit$ = new Subject<void>();

  /** The session being analysed — set by the page input, patched by RPE / alignment edits. */
  readonly sessionSubject = new BehaviorSubject<SavedSession | null>(null);
  readonly session$ = this.sessionSubject.asObservable();

  readonly ftp$ = this.auth.user$.pipe(
    map((u) => u?.ftp ?? null),
    distinctUntilChanged(),
  );
  private readonly cp$ = this.auth.user$.pipe(
    map((u) => u?.criticalPower ?? null),
    distinctUntilChanged(),
  );
  private readonly wPrime$ = this.auth.user$.pipe(
    map((u) => u?.wPrimeJ ?? null),
    distinctUntilChanged(),
  );

  readonly sport$ = this.sessionSubject.pipe(
    map((s) => s?.sportType ?? 'CYCLING'),
    distinctUntilChanged(),
  );

  readonly fitState$: Observable<FitState> = this.sessionSubject.pipe(
    distinctUntilChanged((a, b) => a?.fitFileId === b?.fitFileId && a?.id === b?.id),
    switchMap((session) => {
      if (!session?.fitFileId) return of(EMPTY_FIT);
      return this.retryFit$.pipe(
        startWith(undefined),
        switchMap(() => this.loadFit(session.id)),
      );
    }),
    shareReplay(1),
  );

  /** The recording could not be loaded: asks again. */
  retryFit(): void {
    this.retryFit$.next();
  }

  private loadFit(id: string): Observable<FitState> {
    return this.metrics.downloadStoredFit(id).pipe(
      switchMap((buffer) => from(this.metrics.parseFitFile(buffer))),
      map((result): FitState => {
        const stripped = stripPauses(result.records, result.timerEvents);
        return {
          loading: false,
          error: false,
          records: stripped.records,
          laps: result.laps,
          // Prefer the FIT's own timer time; fall back to the pause-stripped span.
          movingTime: result.totalTimerTime > 0 ? result.totalTimerTime : stripped.movingTime,
          hasGps: stripped.records.some((r) => r.lat != null && r.lng != null),
        };
      }),
      catchError((err) => {
        // Said in the timeline's place, with a way to try again.
        this.toasts.dismissMessage(failureMessage(err, this.translate));
        return of({ ...EMPTY_FIT, error: true });
      }),
      startWith({ ...EMPTY_FIT, loading: true }),
    );
  }

  /** Records once parsed — empty while loading, on error or without a FIT. */
  readonly records$ = this.fitState$.pipe(
    map((f) => (f.loading || f.error ? [] : f.records)),
    distinctUntilChanged(),
    shareReplay(1),
  );

  private readonly recordsAndSport$ = combineLatest([this.records$, this.sport$]).pipe(
    shareReplay(1),
  );

  /** Plot-ready columns for the timeline. */
  readonly series$: Observable<SessionSeries | null> = this.recordsAndSport$.pipe(
    map(([records, sport]) => (records.length ? buildSessionSeries(records, sport) : null)),
    shareReplay(1),
  );

  /** Moving time when it differs from the stored duration (paused sessions). */
  readonly movingTime$: Observable<number | null> = combineLatest([
    this.fitState$,
    this.sessionSubject,
  ]).pipe(
    map(([fit, session]) => {
      if (!session || fit.loading || fit.error || !fit.records.length) return null;
      return Math.abs(fit.movingTime - session.totalDuration) < 5 ? null : fit.movingTime;
    }),
  );

  /** Planned blocks for structured sessions; FIT laps for pool swims. */
  readonly displayBlocks$: Observable<BlockSummary[]> = combineLatest([
    this.sessionSubject,
    this.fitState$,
  ]).pipe(
    map(([session, fit]) => {
      if (!session) return [];
      if (session.sportType === 'SWIMMING' && fit.laps.length)
        return lapsToBlockSummaries(fit.laps);
      return session.blockSummaries ?? [];
    }),
    shareReplay(1),
  );

  // ── Analyses ─────────────────────────────────────────────────────────

  readonly overview$: Observable<SessionOverview | null> = this.records$.pipe(
    map((records) => (records.length ? computeSessionOverview(records) : null)),
    shareReplay(1),
  );

  readonly bestEfforts$: Observable<BestEffort[]> = this.recordsAndSport$.pipe(
    map(([records, sport]) => computeBestEfforts(records, sport)),
    shareReplay(1),
  );

  readonly decoupling$: Observable<DecouplingAnalysis | null> = this.recordsAndSport$.pipe(
    map(([records, sport]) => computeDecouplingAnalysis(records, sport)),
    shareReplay(1),
  );

  readonly climbs$: Observable<Climb[]> = this.recordsAndSport$.pipe(
    map(([records, sport]) => findClimbs(records, sport) ?? []),
    shareReplay(1),
  );

  readonly powerCurve$: Observable<MmpPoint[]> = this.recordsAndSport$.pipe(
    map(([records, sport]) => (sport === 'CYCLING' ? computePowerCurve(records) : [])),
    shareReplay(1),
  );

  readonly cadence$: Observable<CadenceDistribution | null> = this.recordsAndSport$.pipe(
    map(([records, sport]) => computeCadenceDistribution(records, sport)),
    shareReplay(1),
  );

  readonly wPrimeBalance$: Observable<WPrimeBalance | null> = combineLatest([
    this.recordsAndSport$,
    this.cp$,
    this.ftp$,
    this.wPrime$,
  ]).pipe(
    map(([[records, sport], cp, ftp, wp]) =>
      sport === 'CYCLING' ? computeWPrimeBalance(records, cp, ftp, wp) : null,
    ),
    shareReplay(1),
  );

  readonly quadrants$: Observable<QuadrantAnalysis | null> = combineLatest([
    this.recordsAndSport$,
    this.ftp$,
  ]).pipe(
    map(([[records, sport], ftp]) => (sport === 'CYCLING' ? computeQuadrants(records, ftp) : null)),
    shareReplay(1),
  );
}
