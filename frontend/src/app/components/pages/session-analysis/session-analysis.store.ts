import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, from, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import { SavedSession } from '../../../services/history.service';
import { AuthService } from '../../../services/auth.service';
import { FitLap, FitRecord, MetricsService } from '../../../services/metrics.service';
import { ZoneService } from '../../../services/zone.service';
import { SportType, Zone, ZoneBlock, ZoneSystem } from '../../../services/zone';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneInterpolationService } from '../../../services/zone-interpolation.service';
import { BlockSummary } from '../../../services/workout-execution.service';
import { computeDriftCurves } from './fit-timeseries-chart/fit-timeseries-chart.utils';
import { ZoneDistEntry } from './zone-distribution-panel/zone-distribution-panel.component';
import { computeDecoupling, DecouplingResult } from './decoupling-gauge/decoupling-gauge.component';
import { DetectedClimb, detectClimbs } from './climbs-panel/climbs-panel.component';
import { ZoneAverages } from '../../shared/zone-averages-panel/zone-averages-panel.component';
import { AnalysisTab } from './analysis-tabs/analysis-tabs.component';
import { MetricFlags } from './session-timeline-card/session-timeline-card.component';
import { lapsToBlockSummaries, stripPauses } from './session-analysis.utils';
import {
  BestEffort,
  computeBestEfforts,
  computeIntensityProfile,
  computeSessionOverview,
  IntensityProfile,
  SessionOverview,
} from './session-overview.utils';
import { computeZoneAverages, computeZoneDistribution } from './session-zone.utils';

interface FitState {
  loading: boolean;
  error: boolean;
  records: FitRecord[];
  laps: FitLap[];
  movingTime: number;
  /** True when the records carry a GPS track — gates the route map beside the chart. */
  hasGps: boolean;
}

/** Records + resolved zones for the session's sport — shared by every zone-derived stream. */
interface ZoneContext {
  records: FitRecord[];
  sport: SportType;
  zones: Zone[];
  referenceValue: number;
}

export type PlannedBlockView = BlockSummary & {
  zoneLabel?: string;
  zoneColor?: string;
  actualSpeedKmh?: number;
};

const EMPTY_FIT: FitState = {
  loading: false,
  error: false,
  records: [],
  laps: [],
  movingTime: 0,
  hasGps: false,
};

/**
 * Data pipeline behind the session analysis page, provided per component instance: downloads
 * and parses the FIT, resolves the athlete's zones and derives every view model the page and
 * its panels render (zones, blocks, efforts, decoupling, climbs, available tabs).
 */
@Injectable()
export class SessionAnalysisStore {
  private authService = inject(AuthService);
  private metricsService = inject(MetricsService);
  private zoneService = inject(ZoneService);
  private zoneCls = inject(ZoneClassificationService);
  private zoneInterp = inject(ZoneInterpolationService);

  /** The session being analysed — set by the component input, patched by RPE / alignment edits. */
  readonly sessionSubject = new BehaviorSubject<SavedSession | null>(null);
  readonly selectedZoneSystemId$ = new BehaviorSubject<string | null>(null);

  session$ = this.sessionSubject.asObservable();
  ftp$ = this.authService.user$.pipe(map((u) => u?.ftp ?? null));
  criticalPower$ = this.authService.user$.pipe(map((u) => u?.criticalPower ?? null));
  wPrimeJ$ = this.authService.user$.pipe(map((u) => u?.wPrimeJ ?? null));

  fitState$: Observable<FitState> = this.sessionSubject.pipe(
    distinctUntilChanged((a, b) => a?.fitFileId === b?.fitFileId && a?.id === b?.id),
    switchMap((session) => {
      if (!session?.fitFileId) return of(EMPTY_FIT);
      return this.metricsService.downloadStoredFit(session.id).pipe(
        switchMap((buffer) => from(this.metricsService.parseFitFile(buffer))),
        map((result): FitState => {
          const stripped = stripPauses(result.records, result.timerEvents);
          // Prefer session total_timer_time from FIT; fallback to stripped calculation
          const movingTime =
            result.totalTimerTime > 0 ? result.totalTimerTime : stripped.movingTime;
          return {
            loading: false,
            error: false,
            records: stripped.records,
            laps: result.laps,
            movingTime,
            hasGps: stripped.records.some((r) => r.lat != null && r.lng != null),
          };
        }),
        catchError(() => of({ ...EMPTY_FIT, error: true })),
        startWith({ ...EMPTY_FIT, loading: true }),
      );
    }),
    shareReplay(1),
  );

  /** Records once parsed — empty while loading, on error or without a FIT. */
  private records$ = this.fitState$.pipe(
    map((f) => (f.loading || f.error ? [] : f.records)),
    distinctUntilChanged(),
  );

  private sport$ = this.sessionSubject.pipe(
    map((s) => s?.sportType ?? 'CYCLING'),
    distinctUntilChanged(),
  );

  movingTime$: Observable<number | null> = combineLatest([
    this.fitState$,
    this.sessionSubject,
  ]).pipe(
    map(([fit, session]) => {
      if (!fit || fit.loading || fit.error || fit.records.length === 0 || !session) return null;
      if (Math.abs(fit.movingTime - session.totalDuration) < 5) return null;
      return fit.movingTime;
    }),
  );

  userZoneSystems$: Observable<ZoneSystem[]> = combineLatest([
    this.zoneService.getMyZoneSystems().pipe(catchError(() => of([] as ZoneSystem[]))),
    this.sessionSubject,
  ]).pipe(
    map(([systems, session]) => {
      if (!session?.sportType) return [];
      return systems.filter((s) => s.sportType === session.sportType);
    }),
    shareReplay(1),
  );

  // ── Derived session analysis (overview, efforts, decoupling, climbs) ──

  overview$: Observable<SessionOverview | null> = this.records$.pipe(
    map((records) => (records.length ? computeSessionOverview(records) : null)),
    shareReplay(1),
  );

  bestEfforts$: Observable<BestEffort[]> = combineLatest([this.records$, this.sport$]).pipe(
    map(([records, sport]) => computeBestEfforts(records, sport)),
    shareReplay(1),
  );

  decoupling$: Observable<DecouplingResult | null> = combineLatest([
    this.records$,
    this.sport$,
  ]).pipe(
    map(([records, sport]) => (records.length ? computeDecoupling(records, sport) : null)),
    shareReplay(1),
  );

  climbs$: Observable<DetectedClimb[] | null> = combineLatest([this.records$, this.sport$]).pipe(
    map(([records, sport]) => (records.length ? detectClimbs(records, sport) : null)),
    shareReplay(1),
  );

  smoothFactor$ = new BehaviorSubject<number>(10);
  zoneFilters$ = new BehaviorSubject<Set<string>>(new Set());

  /** Data-availability flags for the metric toggle strip — gates which buttons appear. */
  metricFlags$: Observable<MetricFlags> = combineLatest([this.fitState$, this.sport$]).pipe(
    map(([fit, sportType]) => {
      const records = fit.records;
      return {
        sportType,
        hasPower: records.some((r) => r.power > 0),
        hasSpeed: records.some((r) => r.speed > 0),
        hasCadence: records.some((r) => r.cadence > 0),
        hasDrift: computeDriftCurves(records, sportType) !== null,
      };
    }),
    shareReplay(1),
  );

  // ── Zones ────────────────────────────────────────────────────────────

  private zoneContext$: Observable<ZoneContext | null> = combineLatest([
    this.records$,
    this.authService.user$,
    this.sessionSubject,
    this.selectedZoneSystemId$,
    this.userZoneSystems$,
  ]).pipe(
    map(([records, user, session, selectedId, userSystems]) => {
      if (!records.length || !session?.sportType) return null;
      const sport = session.sportType as SportType;
      const resolved = this.zoneCls.resolveZonesAndReference(sport, user, selectedId, userSystems);
      return resolved ? { records, sport, ...resolved } : null;
    }),
    shareReplay(1),
  );

  private classify(ctx: ZoneContext, r: FitRecord): number {
    return this.zoneCls.classifyRecord(r.power, r.speed, ctx.sport, ctx.referenceValue, ctx.zones);
  }

  zoneDistribution$: Observable<ZoneDistEntry[]> = this.zoneContext$.pipe(
    map((ctx) => {
      if (!ctx) return [];
      return computeZoneDistribution(
        ctx.records,
        ctx.sport,
        ctx.zones.map((z, i) => ({
          label: z.label,
          description: z.description ?? '',
          color: this.zoneCls.getZoneColor(i, ctx.zones, ctx.sport),
        })),
        {
          label: this.zoneCls.WALKING_LABEL,
          description: this.zoneCls.WALKING_DESCRIPTION,
          color: this.zoneCls.WALKING_COLOR,
        },
        (r) => this.classify(ctx, r),
      );
    }),
    shareReplay(1),
  );

  intensity$: Observable<IntensityProfile | null> = this.zoneDistribution$.pipe(
    map((zones) => computeIntensityProfile(zones, this.zoneCls.WALKING_LABEL)),
  );

  /**
   * Route map: per-record zone colors — power zones for cycling-with-power, speed/pace zones
   * otherwise. Empty for cycling without power: the map then draws a single accent track.
   */
  recordColors$: Observable<string[]> = this.zoneContext$.pipe(
    map((ctx) => {
      if (!ctx) return [];
      if (ctx.sport === 'CYCLING' && !ctx.records.some((r) => r.power > 0)) return [];
      return ctx.records.map((r) =>
        this.zoneCls.getZoneColor(this.classify(ctx, r), ctx.zones, ctx.sport),
      );
    }),
    shareReplay(1),
  );

  zoneBlocks$: Observable<ZoneBlock[]> = combineLatest([
    this.zoneContext$,
    this.smoothFactor$,
  ]).pipe(
    map(([ctx, smoothFactor]) => {
      // Pool swim FIT records have no meaningful speed — interpolated blocks are noise.
      if (!ctx || ctx.sport === 'SWIMMING') return [];
      return this.zoneInterp.computeZoneBlocks(
        ctx.records,
        ctx.zones,
        ctx.referenceValue,
        ctx.sport,
        smoothFactor,
      );
    }),
    shareReplay(1),
  );

  // For pool swim, derive blocks from FIT laps (0m lap = REST, >0m = INTERVAL).
  // For other sports, use the stored blockSummaries.
  displayBlocks$: Observable<BlockSummary[]> = combineLatest([
    this.sessionSubject,
    this.fitState$,
  ]).pipe(
    map(([session, fit]) => {
      if (!session) return [];
      if (session.sportType === 'SWIMMING' && fit.laps.length > 0) {
        return lapsToBlockSummaries(fit.laps);
      }
      return session.blockSummaries ?? [];
    }),
    shareReplay(1),
  );

  plannedBlocksWithZones$: Observable<PlannedBlockView[]> = combineLatest([
    this.displayBlocks$,
    this.sessionSubject,
    this.authService.user$,
    this.selectedZoneSystemId$,
    this.userZoneSystems$,
  ]).pipe(
    map(([blocks, session, user, selectedId, userSystems]) => {
      if (!blocks.length || !session) return [];
      const sport = session.sportType as SportType;
      const resolved = this.zoneCls.resolveZonesAndReference(sport, user, selectedId, userSystems);
      const isCycling = sport === 'CYCLING';
      return blocks.map((block) => {
        const speedMs =
          !isCycling && block.distanceMeters && block.durationSeconds > 0
            ? block.distanceMeters / block.durationSeconds
            : 0;
        const actualSpeedKmh = isCycling ? undefined : speedMs * 3.6;
        const val = isCycling ? block.actualPower : speedMs;
        if (!val || !resolved) return { ...block, actualSpeedKmh };
        const zi = this.zoneCls.classifyZone((val / resolved.referenceValue) * 100, resolved.zones);
        return {
          ...block,
          zoneLabel: this.zoneCls.getZoneLabel(zi, resolved.zones),
          zoneColor: this.zoneCls.getZoneColor(zi, resolved.zones, sport),
          actualSpeedKmh,
        };
      });
    }),
    shareReplay(1),
  );

  blockColors$: Observable<string[]> = this.plannedBlocksWithZones$.pipe(
    map((blocks) => blocks.map((b) => b.zoneColor ?? '')),
  );

  availableZoneChips$: Observable<{ label: string; color: string }[]> = this.zoneDistribution$.pipe(
    map((zones) =>
      zones.filter((z) => z.seconds > 0).map((z) => ({ label: z.label, color: z.color })),
    ),
  );

  filteredZoneBlocks$: Observable<ZoneBlock[]> = combineLatest([
    this.zoneBlocks$,
    this.zoneFilters$,
  ]).pipe(
    map(([blocks, filters]) =>
      filters.size === 0 ? blocks : blocks.filter((b) => filters.has(b.zoneLabel)),
    ),
  );

  /** Averages over the records in the active zone filter (null when no filter is applied). */
  zoneAverages$: Observable<ZoneAverages | null> = combineLatest([
    this.zoneContext$,
    this.zoneFilters$,
  ]).pipe(
    map(([ctx, filters]) => {
      if (!ctx || filters.size === 0) return null;
      return computeZoneAverages(ctx.records, filters, (r) =>
        this.zoneCls.getZoneLabel(this.classify(ctx, r), ctx.zones),
      );
    }),
    shareReplay(1),
  );

  filteredPlannedBlocks$: Observable<PlannedBlockView[]> = combineLatest([
    this.plannedBlocksWithZones$,
    this.zoneFilters$,
  ]).pipe(
    map(([blocks, filters]) =>
      filters.size === 0
        ? blocks
        : blocks.filter((b) => b.zoneLabel != null && filters.has(b.zoneLabel)),
    ),
  );

  toggleZoneFilter(label: string): void {
    const current = new Set(this.zoneFilters$.value);
    if (current.has(label)) current.delete(label);
    else current.add(label);
    this.zoneFilters$.next(current);
  }

  clearZoneFilters(): void {
    this.zoneFilters$.next(new Set());
  }

  /** Only the sections that have something to show for this session. */
  tabs$: Observable<AnalysisTab[]> = combineLatest([
    this.records$,
    this.sport$,
    this.displayBlocks$,
    this.zoneBlocks$,
    this.decoupling$,
    this.climbs$,
    this.overview$,
  ]).pipe(
    map(([records, sport, blocks, zoneBlocks, decoupling, climbs, overview]) => {
      const tabs: AnalysisTab[] = [];
      if (records.length) tabs.push({ id: 'overview', labelKey: 'SESSION_ANALYSIS.TAB_OVERVIEW' });
      if (blocks.length || zoneBlocks.length) {
        tabs.push({
          id: 'intervals',
          labelKey: 'SESSION_ANALYSIS.TAB_INTERVALS',
          badge: blocks.length || null,
        });
      }
      if (sport === 'CYCLING' && overview?.hasPower) {
        tabs.push({ id: 'power', labelKey: 'SESSION_ANALYSIS.TAB_POWER' });
      }
      const hasCadenceView = overview?.hasCadence && (sport === 'CYCLING' || sport === 'RUNNING');
      if (decoupling || hasCadenceView) {
        tabs.push({ id: 'endurance', labelKey: 'SESSION_ANALYSIS.TAB_ENDURANCE' });
      }
      if (climbs?.length) {
        tabs.push({
          id: 'terrain',
          labelKey: 'SESSION_ANALYSIS.TAB_TERRAIN',
          badge: climbs.length,
        });
      }
      return tabs;
    }),
    shareReplay(1),
  );
}
