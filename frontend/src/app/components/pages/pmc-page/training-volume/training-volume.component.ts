import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { combineLatest, map, shareReplay, Subject, switchMap } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalyticsService } from '../../../../services/analytics.service';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric, VolumeSpan } from '../../../shared/volume-chart/volume-chart.utils';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { loadState } from '../../../../utils/load-state.util';
import { PeriodPickerComponent } from '../../analytics/period-picker/period-picker.component';
import { PeriodDays, periodRange } from '../../analytics/period-picker/period';
import { uiLocale } from '../../../../utils/locale.util';
import { volumeSummary } from './volume-summary';
import { formatPeriodLabel } from '../../analytics/volume-page/period-label';
import { IntensityDistributionComponent } from '../../analytics/volume-page/intensity-distribution/intensity-distribution.component';
import { formatFixed } from '../../../shared/format/format.utils';

/**
 * Volume and intensity section of the Form page (formerly its own page, /analytics/volume):
 * hours, TSS and distance per week or month, and the three-zone intensity split.
 */
@Component({
  selector: 'app-training-volume',
  standalone: true,
  imports: [
    AsyncPipe,
    DecimalPipe,
    TranslatePipe,
    VolumeChartComponent,
    VolumeMetricToggleComponent,
    IntensityDistributionComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    PeriodPickerComponent,
    SegmentedComponent,
    RouterLink,
  ],
  templateUrl: './training-volume.component.html',
  styleUrl: './training-volume.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingVolumeComponent {
  private analyticsService = inject(AnalyticsService);

  readonly periods: readonly PeriodDays[] = [42, 90, 182, 365];
  readonly groupings: SegmentedOption<VolumeSpan['groupBy']>[] = [
    { value: 'week', label: 'ANALYTICS.WEEKS' },
    { value: 'month', label: 'ANALYTICS.MONTHS' },
  ];

  /** Rolling window shown, `null` once the athlete types their own dates. */
  readonly period = signal<PeriodDays | null>(90);
  readonly metric = signal<VolumeMetric>('time');
  /** Range and grouping the figures on screen belong to. */
  readonly span = signal<VolumeSpan>({ ...periodRange(90), groupBy: 'week' });
  /** The typed dates do not make a range; the figures on screen stay those of `span`. */
  readonly datesProblem = signal<'MISSING' | 'ORDER' | null>(null);

  readonly retry$ = new Subject<void>();

  readonly volume$ = combineLatest([
    toObservable(this.span).pipe(
      switchMap((span) =>
        loadState(
          () => this.analyticsService.getVolume(span.from, span.to, span.groupBy),
          this.retry$,
        ).pipe(map((state) => ({ state, span }))),
      ),
    ),
    toObservable(this.metric),
  ]).pipe(
    map(([{ state, span }, metric]) => ({
      status: state.status,
      entries: state.data ?? [],
      summary: state.data?.length ? volumeSummary(state.data, span, metric) : null,
    })),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  constructor() {
    // Links to the old volume page land on /pmc#volume: bring the section into view.
    const host = inject(ElementRef<HTMLElement>);
    if (inject(ActivatedRoute).snapshot.fragment === 'volume') {
      afterNextRender(() => host.nativeElement.scrollIntoView({ block: 'start' }));
    }
  }

  selectPeriod(days: PeriodDays): void {
    this.period.set(days);
    this.datesProblem.set(null);
    this.updateSpan(periodRange(days));
  }

  /** Shows the date fields, filled with the range on screen. */
  openCustomDates(): void {
    this.period.set(null);
  }

  updateSpan(change: Partial<VolumeSpan>): void {
    this.span.update((span) => ({ ...span, ...change }));
  }

  /** The athlete's own dates: applied once they make a range. */
  setDates(from: string, to: string): void {
    this.datesProblem.set(!from || !to ? 'MISSING' : from > to ? 'ORDER' : null);
    if (!this.datesProblem()) this.updateSpan({ from, to });
  }

  periodLabel(period: string): string {
    return formatPeriodLabel(period, uiLocale());
  }

  formatDuration(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  formatDistance(meters: number): string {
    if (meters >= 1000) return `${formatFixed(meters / 1000, 1)} km`;
    return `${Math.round(meters)} m`;
  }
}
