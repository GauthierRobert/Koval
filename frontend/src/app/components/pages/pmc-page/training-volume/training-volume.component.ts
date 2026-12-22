import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { combineLatest, map } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalyticsService } from '../../../../services/analytics.service';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric, VolumeSpan } from '../../../shared/volume-chart/volume-chart.utils';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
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
    PeriodPickerComponent,
    SegmentedComponent,
    RouterLink,
  ],
  templateUrl: './training-volume.component.html',
  styleUrl: './training-volume.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingVolumeComponent implements OnInit {
  private analyticsService = inject(AnalyticsService);

  readonly loading$ = this.analyticsService.loading$;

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

  readonly volume$ = combineLatest([
    this.analyticsService.volume$,
    toObservable(this.span),
    toObservable(this.metric),
  ]).pipe(
    map(([entries, span, metric]) => ({
      entries,
      summary: volumeSummary(entries, span, metric),
    })),
  );

  constructor() {
    // Links to the old volume page land on /pmc#volume: bring the section into view.
    const host = inject(ElementRef<HTMLElement>);
    if (inject(ActivatedRoute).snapshot.fragment === 'volume') {
      afterNextRender(() => host.nativeElement.scrollIntoView({ block: 'start' }));
    }
  }

  ngOnInit(): void {
    this.loadData();
  }

  selectPeriod(days: PeriodDays): void {
    this.period.set(days);
    this.updateSpan(periodRange(days));
  }

  /** Shows the date fields, filled with the range on screen. */
  openCustomDates(): void {
    this.period.set(null);
  }

  updateSpan(change: Partial<VolumeSpan>): void {
    this.span.update((span) => ({ ...span, ...change }));
    this.loadData();
  }

  private loadData(): void {
    const { from, to, groupBy } = this.span();
    if (from && to && from <= to) this.analyticsService.loadVolume(from, to, groupBy);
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
