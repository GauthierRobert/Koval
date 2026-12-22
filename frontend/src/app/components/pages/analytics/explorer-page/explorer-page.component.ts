import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  finalize,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import {
  ExplorerResponse,
  PerformanceAnalyticsService,
  SavedChart,
} from '../../../../services/performance-analytics.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { toDateKey } from '../../../../utils/date.utils';
import { pollWhileRidesPending } from '../poll-pending.util';
import { ExplorerChartComponent } from './explorer-chart/explorer-chart.component';
import { ExplorerControlsComponent } from './explorer-controls/explorer-controls.component';
import { ExplorerSavedChartsComponent } from './explorer-saved-charts/explorer-saved-charts.component';
import { MetricDef, metricDef } from './explorer-metrics';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { PeriodPickerComponent } from '../period-picker/period-picker.component';
import { nearestPeriod, PeriodDays } from '../period-picker/period';
import { ExplorerSaveChartComponent } from './explorer-save-chart/explorer-save-chart.component';
import { buildExplorerView, DEFAULT_CONFIG, ExplorerConfig, savedAs } from './explorer-view';

/**
 * Metric explorer: any per-session metric over time, against another metric, or as a
 * distribution, filtered by sport and races. Charts can be kept and re-opened.
 */
@Component({
  selector: 'app-explorer-page',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    PeriodPickerComponent,
    ExplorerSaveChartComponent,
    ChartPanelSkeletonComponent,
    ExplorerChartComponent,
    ExplorerControlsComponent,
    ExplorerSavedChartsComponent,
  ],
  templateUrl: './explorer-page.component.html',
  styleUrl: './explorer-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerPageComponent {
  private readonly analytics = inject(PerformanceAnalyticsService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly periods: readonly PeriodDays[] = [90, 182, 365, 730, 1095];
  readonly stats = [
    { id: 'median', label: 'EXPLORER.STAT_MEDIAN' },
    { id: 'mean', label: 'EXPLORER.STAT_MEAN' },
    { id: 'min', label: 'EXPLORER.STAT_MIN' },
    { id: 'max', label: 'EXPLORER.STAT_MAX' },
  ] as const;

  private readonly config$ = new BehaviorSubject<ExplorerConfig>(DEFAULT_CONFIG);
  private readonly refreshCharts$ = new BehaviorSubject<void>(undefined);
  readonly saving$ = new BehaviorSubject(false);

  /** Sessions of the range, `null` while loading; re-fetched while rides are being analysed. */
  private readonly data$: Observable<ExplorerResponse | null> = this.config$.pipe(
    map((c) => c.rangeDays),
    distinctUntilChanged(),
    switchMap((days) => {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - days);
      const empty: ExplorerResponse = {
        from: toDateKey(from),
        to: toDateKey(to),
        metrics: [],
        sessions: [],
        pendingRides: 0,
      };
      return pollWhileRidesPending(() =>
        this.analytics.getExplorerSessions(toDateKey(from), toDateKey(to)),
      ).pipe(
        catchError(() => of(empty)),
        startWith(null),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly savedCharts$: Observable<SavedChart[]> = this.refreshCharts$.pipe(
    switchMap(() =>
      this.analytics.listSavedCharts().pipe(catchError(() => of([] as SavedChart[]))),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly vm$ = combineLatest({
    data: this.data$,
    config: this.config$,
    charts: this.savedCharts$.pipe(startWith([] as SavedChart[])),
  }).pipe(
    map(({ data, config, charts }) => ({
      charts,
      openChart: savedAs(charts, config),
      config,
      loading: data === null,
      pending: data?.pendingRides ?? 0,
      total: data?.sessions.length ?? 0,
      view: data ? buildExplorerView(data, config, Date.now()) : null,
      suggestedName: this.suggestedName(config),
      period: nearestPeriod(config.rangeDays, this.periods),
    })),
  );

  setConfig(config: ExplorerConfig): void {
    this.config$.next(config);
  }

  setRange(days: PeriodDays): void {
    this.config$.next({ ...this.config$.value, rangeDays: days });
  }

  /** A default name for the current chart, e.g. "Efficiency factor vs Duration". */
  private suggestedName(config: ExplorerConfig): string {
    const y = this.translate.instant(metricDef(config.metric).labelKey);
    if (config.chartType !== 'SCATTER') return y;
    return `${y} vs ${this.translate.instant(metricDef(config.xMetric).labelKey)}`;
  }

  /** "Duration (h)": a metric's name with its unit, for an axis. */
  axisLabel(def: MetricDef): string {
    const name = this.translate.instant(def.labelKey);
    return def.unit && !name.includes(def.unit) ? `${name} (${def.unit})` : name;
  }

  applySaved(chart: SavedChart): void {
    this.config$.next({
      chartType: chart.chartType,
      metric: chart.metric,
      xMetric: chart.xMetric ?? DEFAULT_CONFIG.xMetric,
      sports: chart.sports ?? [],
      rangeDays: chart.rangeDays,
      raceFilter: chart.raceFilter ?? 'ALL',
    });
  }

  saveChart(name: string): void {
    const c = this.config$.value;
    this.saving$.next(true);
    this.analytics
      .saveChart({
        name,
        chartType: c.chartType,
        metric: c.metric,
        xMetric: c.chartType === 'SCATTER' ? c.xMetric : null,
        sports: c.sports,
        rangeDays: c.rangeDays,
        raceFilter: c.raceFilter,
      })
      .pipe(
        finalize(() => this.saving$.next(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.refreshCharts$.next());
  }

  async deleteChart(chart: SavedChart): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('EXPLORER.DELETE_CONFIRM', { name: chart.name }),
      danger: true,
    });
    if (!confirmed) return;
    this.analytics
      .deleteChart(chart.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshCharts$.next());
  }
}
