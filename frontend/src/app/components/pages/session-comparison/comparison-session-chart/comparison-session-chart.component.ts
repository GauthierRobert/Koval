import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, combineLatest, from, of, throwError } from 'rxjs';
import { catchError, distinctUntilChanged, map, shareReplay, switchMap } from 'rxjs/operators';
import { FitRecord, MetricsService } from '../../../../services/metrics.service';
import { SportType, ZoneBlock } from '../../../../services/zone';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { ZoneInterpolationService } from '../../../../services/zone-interpolation.service';
import { BlockSummary } from '../../../../services/workout-execution.service';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { FitTimeseriesChartComponent } from '../../session-analysis/fit-timeseries-chart/fit-timeseries-chart.component';
import { stripPauses } from '../../session-analysis/session-analysis.utils';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { failureMessage } from '../../../../utils/failure-message.util';
import { loadState } from '../../../../utils/load-state.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { formatDuration } from '../../../shared/format/format.utils';
import { formatPaceSeconds, paceFromSpeed } from '../comparison.utils';
import { ChartDisplay, ResolvedZones } from '../comparison-timeline/chart-display';
import { computeScopedMetrics, ScopedMetrics } from './scoped-metrics';
import { formatDayHeader } from '../../../../utils/date.utils';

const SCOPE_KEYS: Record<string, string> = {
  selection: 'SESSION_COMPARE.SCOPE_SELECTION',
  zone: 'SESSION_COMPARE.SCOPE_ZONE',
  'zone-selection': 'SESSION_COMPARE.SCOPE_ZONE_SELECTION',
};

interface Stat {
  labelKey: string;
  value: string;
  unit: string;
}

/**
 * One compared session's timeline: stored FIT drawn with the shared display settings, plus a
 * strip of averages that follows the brush selection and the zone filter of this chart.
 */
@Component({
  selector: 'app-comparison-session-chart',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    FitTimeseriesChartComponent,
    EmptyStateComponent,
    LoadErrorComponent,
  ],
  templateUrl: './comparison-session-chart.component.html',
  styleUrl: './comparison-session-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonSessionChartComponent implements OnChanges {
  @Input({ required: true }) session!: ComparisonSessionEntry;
  @Input({ required: true }) sportType!: string;
  @Input({ required: true }) letter!: string;
  @Input({ required: true }) color!: string;
  @Input() isReference = false;
  @Input({ required: true }) set display(v: ChartDisplay) {
    this.display$.next(v);
  }
  @Input() set zones(v: ResolvedZones | null) {
    this.zones$.next(v);
  }

  private metricsService = inject(MetricsService);
  private zoneCls = inject(ZoneClassificationService);
  private zoneInterp = inject(ZoneInterpolationService);
  private toasts = inject(ErrorToastService);
  private translate = inject(TranslateService);

  readonly display$ = new BehaviorSubject<ChartDisplay | null>(null);
  private zones$ = new BehaviorSubject<ResolvedZones | null>(null);
  private sessionId$ = new BehaviorSubject<string>('');
  private selection$ = new BehaviorSubject<{ startIdx: number; endIdx: number } | null>(null);

  blocks: BlockSummary[] = [];
  date = '';

  readonly retry$ = new Subject<void>();
  /** The recording; empty for a session without one. */
  readonly fit$ = this.sessionId$.pipe(
    distinctUntilChanged(),
    switchMap((id) => loadState(() => this.loadRecords(id), this.retry$)),
    map(({ status, data }) => ({ status, records: data ?? [] })),
    shareReplay(1),
  );

  readonly zoneBlocks$: Observable<ZoneBlock[]> = combineLatest([
    this.fit$,
    this.zones$,
    this.display$,
  ]).pipe(
    map(([fit, zones, display]) => {
      if (!fit.records.length || !zones || !display || display.blockMode !== 'interpolated')
        return [];
      if (this.sportType === 'SWIMMING') return [];
      return this.zoneInterp.computeZoneBlocks(
        fit.records,
        zones.zones,
        zones.referenceValue,
        this.sportType as SportType,
        display.smoothFactor,
      );
    }),
  );

  private readonly scoped$: Observable<ScopedMetrics> = combineLatest([
    this.fit$,
    this.selection$,
    this.display$,
    this.zones$,
  ]).pipe(
    map(([fit, selection, display, zones]) => {
      const filters = display?.zoneFilters ?? new Set<string>();
      const keep =
        filters.size && zones ? (r: FitRecord) => filters.has(this.zoneLabel(r, zones)) : null;
      return computeScopedMetrics(this.session, fit.records, selection, keep);
    }),
  );

  readonly summary$: Observable<{ scopeKey: string | null; stats: Stat[]; spoken: string }> =
    this.scoped$.pipe(
      map((m) => {
        const scopeKey = m.scope === 'full' ? null : SCOPE_KEYS[m.scope];
        const stats = this.toStats(m);
        const said = stats.map((s) => `${this.translate.instant(s.labelKey)} ${s.value} ${s.unit}`);
        if (scopeKey) said.unshift(this.translate.instant(scopeKey));
        return { scopeKey, stats, spoken: said.join(', ') };
      }),
    );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['session']) {
      this.selection$.next(null);
      this.sessionId$.next(this.session.id);
      this.date = formatDayHeader(this.session.completedAt, 'dateYear');
      this.blocks = (this.session.blockSummaries ?? []).map((b) => ({
        ...b,
        distanceMeters: b.distanceMeters ?? undefined,
      }));
    }
  }

  private loadRecords(id: string): Observable<FitRecord[]> {
    return this.metricsService.downloadStoredFit(id).pipe(
      switchMap((buffer) => from(this.metricsService.parseFitFile(buffer))),
      map((r) => stripPauses(r.records, r.timerEvents).records),
      catchError((err) => {
        this.toasts.dismissMessage(failureMessage(err, this.translate)); // said in the chart
        return err?.status === 404 ? of([]) : throwError(() => err);
      }),
    );
  }

  onSelectionChange(sel: { startIdx: number; endIdx: number } | null): void {
    this.selection$.next(sel);
  }

  private zoneLabel(r: FitRecord, z: ResolvedZones): string {
    const sport = this.sportType as SportType;
    const zi = this.zoneCls.classifyRecord(r.power, r.speed, sport, z.referenceValue, z.zones);
    return zi === this.zoneCls.WALKING_ZONE_INDEX
      ? this.zoneCls.WALKING_LABEL
      : this.zoneCls.getZoneLabel(zi, z.zones);
  }

  private toStats(m: ScopedMetrics): Stat[] {
    const out: Stat[] = [
      {
        labelKey: 'SESSION_COMPARE.METRIC_DURATION',
        value: formatDuration(m.durationSec),
        unit: '',
      },
    ];
    const r = (v: number) => (v > 0 ? String(Math.round(v)) : '—');
    if (this.sportType === 'CYCLING') {
      out.push({ labelKey: 'SESSION_COMPARE.METRIC_AVG_POWER', value: r(m.avgPower), unit: 'W' });
      out.push({
        labelKey: 'SESSION_COMPARE.METRIC_NORM_POWER',
        value: r(m.normalizedPower),
        unit: 'W',
      });
    } else {
      const unit = this.sportType === 'SWIMMING' ? '/100m' : '/km';
      const pace =
        m.avgSpeed > 0 ? formatPaceSeconds(paceFromSpeed(m.avgSpeed, this.sportType)) : '—';
      out.push({ labelKey: 'SESSION_COMPARE.METRIC_AVG_PACE', value: pace, unit });
    }
    out.push({ labelKey: 'SESSION_COMPARE.METRIC_AVG_HR', value: r(m.avgHR), unit: 'bpm' });
    out.push({
      labelKey: 'SESSION_COMPARE.METRIC_AVG_CAD',
      value: r(m.avgCadence),
      unit: this.sportType === 'CYCLING' ? 'rpm' : 'spm',
    });
    return out;
  }
}
