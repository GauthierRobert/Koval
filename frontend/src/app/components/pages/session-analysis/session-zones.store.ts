import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, merge, Observable, Subject } from 'rxjs';
import { map, shareReplay, startWith } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { FitRecord } from '../../../services/metrics.service';
import { ZoneService } from '../../../services/zone.service';
import { SportType, Zone, ZoneBlock, ZoneSystem } from '../../../services/zone';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneInterpolationService } from '../../../services/zone-interpolation.service';
import { loadState } from '../../../utils/load-state.util';
import { SessionAnalysisStore } from './session-analysis.store';
import { zonePaint, ZonePaint } from './analysis/zone-paint';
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
  private readonly translate = inject(TranslateService);

  readonly selectedSystemId$ = new BehaviorSubject<string | null>(null);
  /** Zone labels the athlete filtered on (empty = no filter). */
  readonly filters$ = new BehaviorSubject<Set<string>>(new Set());

  private readonly retrySystems$ = new Subject<void>();
  private readonly allSystems$ = loadState(
    () => this.zoneService.getMyZoneSystems(),
    this.retrySystems$,
  ).pipe(shareReplay(1));

  /** The athlete's own zones could not be loaded: Koval's default ones are shown instead. */
  readonly systemsFailed$ = this.allSystems$.pipe(map((s) => s.status === 'failed'));

  readonly systems$: Observable<ZoneSystem[]> = combineLatest([
    this.allSystems$,
    this.core.sport$,
  ]).pipe(
    map(([{ data }, sport]) => (data ?? []).filter((s) => s.sportType === sport)),
    shareReplay(1),
  );

  /** Emits now and when the texts change: Koval's own zones have a translated name. */
  private readonly language$ = merge(
    this.translate.onLangChange,
    this.translate.onTranslationChange,
  ).pipe(startWith(null));

  private readonly resolved$ = combineLatest([
    this.core.sport$,
    this.auth.user$,
    this.selectedSystemId$,
    this.systems$,
    this.language$,
  ]).pipe(
    map(([sportType, user, id, systems]) => {
      const sport = sportType as SportType;
      const r = this.zoneCls.resolveZonesAndReference(sport, user, id, systems);
      if (!r) return null;
      const zones = r.zones.map((z, i) => ({ ...z, description: this.zoneName(z, i, sport) }));
      return { ...r, sport, zones };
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

  /** Koval's default names are translated, the names of a custom system are the athlete's. */
  private zoneName(zone: Zone, index: number, sport: SportType): string {
    const standard = this.zoneCls.defaultZonesBySport[sport]?.[index]?.description;
    if (!zone.description || zone.description !== standard) return zone.description ?? '';
    return this.translate.instant(`THRESHOLDS.ZONE_${sport}_${index + 1}`);
  }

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
          description: this.translate.instant('ANALYSIS.ZONES.WALKING'),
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
      return zonePaint(this.zoneCls, r.sport, r.zones, r.referenceValue, series);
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

  /**
   * Whether a value of the painted lane is inside the zone filter (null = no filter). The chart
   * dims its columns with it, so a column is lit exactly when its colour is a selected zone.
   */
  readonly paintActive$: Observable<((v: number) => boolean) | null> = combineLatest([
    this.paint$,
    this.filters$,
  ]).pipe(
    map(([paint, filters]) =>
      paint && filters.size > 0 ? (v: number) => filters.has(paint.label(v)) : null,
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

  retrySystems(): void {
    this.retrySystems$.next();
  }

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
