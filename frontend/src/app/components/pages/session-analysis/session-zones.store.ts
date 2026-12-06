import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { FitRecord } from '../../../services/metrics.service';
import { ZoneService } from '../../../services/zone.service';
import { SportType, Zone, ZoneBlock, ZoneSystem } from '../../../services/zone';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneInterpolationService } from '../../../services/zone-interpolation.service';
import { SessionAnalysisStore } from './session-analysis.store';
import { MetricKey } from './analysis/series';
import {
  computeZoneAverages,
  computeZoneDistribution,
  ZoneAverages,
  ZoneDistEntry,
} from './analysis/zones';
import { computeIntensityProfile, IntensityProfile } from './analysis/overview';
import { IntervalRow, intervalsFromBlocks, intervalsFromZoneBlocks } from './analysis/intervals';

/** Records + resolved zones for the session's sport — shared by every zone-derived stream. */
interface ZoneContext {
  records: FitRecord[];
  sport: SportType;
  zones: Zone[];
  referenceValue: number;
  /** True for a heart-rate zone system: samples are classified by heart rate (bpm). */
  heartRate?: boolean;
}

/** How the timeline paints its primary lane by zone. */
export interface ZonePaint {
  lane: MetricKey;
  color: (v: number) => string;
}

/** Smoothing for auto-detected zone segments (zone interpolation service). */
const AUTO_SEGMENT_SMOOTHING = 10;

/**
 * Zone-dependent views of the session: time in zone, intensity split, zone colours for the
 * timeline and the route map, laps and auto-detected segments, and the zone filter.
 */
@Injectable()
export class SessionZonesStore {
  private readonly core = inject(SessionAnalysisStore);
  private readonly auth = inject(AuthService);
  private readonly zoneService = inject(ZoneService);
  private readonly zoneCls = inject(ZoneClassificationService);
  private readonly zoneInterp = inject(ZoneInterpolationService);

  readonly selectedSystemId$ = new BehaviorSubject<string | null>(null);
  /** Zone labels the athlete filtered on (empty = no filter). */
  readonly filters$ = new BehaviorSubject<Set<string>>(new Set());

  readonly systems$: Observable<ZoneSystem[]> = combineLatest([
    this.zoneService.getMyZoneSystems().pipe(catchError(() => of([] as ZoneSystem[]))),
    this.core.sport$,
  ]).pipe(
    map(([systems, sport]) => systems.filter((s) => s.sportType === sport)),
    shareReplay(1),
  );

  private readonly resolved$ = combineLatest([
    this.core.sport$,
    this.auth.user$,
    this.selectedSystemId$,
    this.systems$,
  ]).pipe(
    map(([sport, user, id, systems]) => {
      const r = this.zoneCls.resolveZonesAndReference(sport as SportType, user, id, systems);
      return r ? { sport: sport as SportType, ...r } : null;
    }),
    shareReplay(1),
  );

  private readonly context$: Observable<ZoneContext | null> = combineLatest([
    this.core.records$,
    this.resolved$,
  ]).pipe(
    map(([records, r]) => (records.length && r ? { records, ...r } : null)),
    shareReplay(1),
  );

  private classify(ctx: ZoneContext, r: FitRecord): number {
    if (ctx.heartRate)
      return this.zoneCls.classifyHeartRate(r.heartRate, ctx.referenceValue, ctx.zones);
    return this.zoneCls.classifyRecord(r.power, r.speed, ctx.sport, ctx.referenceValue, ctx.zones);
  }

  readonly distribution$: Observable<ZoneDistEntry[]> = this.context$.pipe(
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

  readonly intensity$: Observable<IntensityProfile | null> = this.distribution$.pipe(
    map((zones) => computeIntensityProfile(zones, this.zoneCls.WALKING_LABEL)),
    shareReplay(1),
  );

  /** Route map: per-record zone colours (empty for rides without power: plain track). */
  readonly recordColors$: Observable<string[]> = this.context$.pipe(
    map((ctx) => {
      if (!ctx) return [];
      if (ctx.sport === 'CYCLING' && !ctx.records.some((r) => r.power > 0)) return [];
      return ctx.records.map((r) =>
        this.zoneCls.getZoneColor(this.classify(ctx, r), ctx.zones, ctx.sport),
      );
    }),
    shareReplay(1),
  );

  /** Power lane (rides) or pace lane (runs) painted by zone; null when there is no reference. */
  readonly paint$: Observable<ZonePaint | null> = combineLatest([
    this.resolved$,
    this.core.series$,
  ]).pipe(
    map(([r, series]) => {
      if (!r || !series) return null;
      const { sport, zones, referenceValue: ref } = r;
      const colorOfPct = (pct: number) =>
        this.zoneCls.getZoneColor(this.zoneCls.classifyZone(pct, zones), zones, sport);
      if (sport === 'CYCLING' && series.metrics.power) {
        return { lane: 'power' as const, color: (w: number) => colorOfPct((w / ref) * 100) };
      }
      if (sport === 'RUNNING' && series.metrics.speed) {
        const walk = this.zoneCls.RUNNING_WALK_THRESHOLD_MS;
        return {
          lane: 'speed' as const,
          color: (pace: number) => {
            const ms = 1000 / pace;
            return ms < walk ? this.zoneCls.WALKING_COLOR : colorOfPct((ms / ref) * 100);
          },
        };
      }
      return null;
    }),
    shareReplay(1),
  );

  private readonly labels$: Observable<string[] | null> = this.context$.pipe(
    map((ctx) =>
      ctx
        ? ctx.records.map((r) => this.zoneCls.getZoneLabel(this.classify(ctx, r), ctx.zones))
        : null,
    ),
    shareReplay(1),
  );

  /** Per record: 1 inside the zone filter, 0 outside; null when no filter is set. */
  readonly mask$: Observable<Float32Array | null> = combineLatest([
    this.labels$,
    this.filters$,
  ]).pipe(
    map(([labels, filters]) => {
      if (!labels || filters.size === 0) return null;
      return Float32Array.from(labels, (l) => (filters.has(l) ? 1 : 0));
    }),
    shareReplay(1),
  );

  /** Averages over the filtered zones' samples. */
  readonly averages$: Observable<ZoneAverages | null> = combineLatest([
    this.context$,
    this.filters$,
  ]).pipe(
    map(([ctx, filters]) => {
      if (!ctx || filters.size === 0) return null;
      return computeZoneAverages(ctx.records, filters, (r) =>
        this.zoneCls.getZoneLabel(this.classify(ctx, r), ctx.zones),
      );
    }),
    shareReplay(1),
  );

  private readonly zoneBlocks$: Observable<ZoneBlock[]> = this.context$.pipe(
    map((ctx) => {
      // Pool swim records carry no usable speed: auto segments would be noise.
      if (!ctx || ctx.sport === 'SWIMMING') return [];
      return this.zoneInterp.computeZoneBlocks(
        ctx.records,
        ctx.zones,
        ctx.referenceValue,
        ctx.sport,
        AUTO_SEGMENT_SMOOTHING,
      );
    }),
    shareReplay(1),
  );

  /** Laps / planned blocks with the zone of their actual output. */
  readonly laps$: Observable<IntervalRow[]> = combineLatest([
    this.core.displayBlocks$,
    this.core.series$,
    this.resolved$,
  ]).pipe(
    map(([blocks, series, r]) => {
      if (!blocks.length) return [];
      const zoned = blocks.map((b) => {
        if (!r) return b;
        const speed =
          b.distanceMeters && b.durationSeconds > 0 ? b.distanceMeters / b.durationSeconds : 0;
        const value = r.sport === 'CYCLING' ? b.actualPower : speed;
        if (!value) return b;
        const zi = this.zoneCls.classifyZone((value / r.referenceValue) * 100, r.zones);
        return {
          ...b,
          zoneLabel: this.zoneCls.getZoneLabel(zi, r.zones),
          zoneColor: this.zoneCls.getZoneColor(zi, r.zones, r.sport),
        };
      });
      return intervalsFromBlocks(zoned, series?.t ?? new Float64Array());
    }),
    shareReplay(1),
  );

  readonly autoSegments$: Observable<IntervalRow[]> = combineLatest([
    this.zoneBlocks$,
    this.core.series$,
  ]).pipe(
    map(([blocks, series]) => (series ? intervalsFromZoneBlocks(blocks, series.t) : [])),
    shareReplay(1),
  );

  toggleFilter(label: string): void {
    const next = new Set(this.filters$.value);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    this.filters$.next(next);
  }

  clearFilters(): void {
    this.filters$.next(new Set());
  }

  reset(): void {
    this.selectedSystemId$.next(null);
    this.clearFilters();
  }
}
