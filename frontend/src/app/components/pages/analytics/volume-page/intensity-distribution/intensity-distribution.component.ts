import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Subject } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';
import {
  IntensityBasis,
  PerformanceAnalyticsService,
} from '../../../../../services/performance-analytics.service';
import { loadState } from '../../../../../utils/load-state.util';
import {
  SegmentedComponent,
  SegmentedOption,
} from '../../../../shared/segmented/segmented.component';
import { EmptyStateComponent } from '../../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/load-error/load-error.component';
import { pollWhileRidesPending } from '../../poll-pending.util';
import {
  dominantModel,
  totalSeconds,
  WeekColumn,
  weekColumns,
  zoneShares,
} from './intensity-distribution.utils';
import { PercentTextPipe } from '../../../../../utils/percent.pipe';
import { formatDuration } from '../../../../shared/format/format.utils';
import { formatDayHeader } from '../../../../../utils/date.utils';

const formatWeek = (iso: string) => formatDayHeader(iso, 'date');

/**
 * Training intensity distribution: time below, between and above the two thresholds, for the
 * whole range and week by week, named after the model it fits (polarized, pyramidal...).
 */
@Component({
  selector: 'app-intensity-distribution',
  standalone: true,
  imports: [
    PercentTextPipe,
    AsyncPipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    SegmentedComponent,
    EmptyStateComponent,
    LoadErrorComponent,
  ],
  templateUrl: './intensity-distribution.component.html',
  styleUrl: './intensity-distribution.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntensityDistributionComponent {
  private readonly analytics = inject(PerformanceAnalyticsService);
  private readonly translate = inject(TranslateService);

  /** `YYYY-MM-DD`, inclusive. */
  readonly from = input.required<string>();
  readonly to = input.required<string>();

  readonly bases: SegmentedOption<IntensityBasis>[] = [
    { value: 'POWER', label: 'TID.BASIS_POWER' },
    { value: 'HEART_RATE', label: 'TID.BASIS_HEART_RATE' },
  ];
  readonly zones = [
    { key: 'z1', label: 'TID.EASY', range: 'TID.EASY_RANGE' },
    { key: 'z2', label: 'TID.MODERATE', range: 'TID.MODERATE_RANGE' },
    { key: 'z3', label: 'TID.HARD', range: 'TID.HARD_RANGE' },
  ] as const;

  /** Week read out under the columns; the latest one until the athlete points at another. */
  readonly selectedWeek = signal<string | null>(null);

  readonly basis$ = new BehaviorSubject<IntensityBasis>('POWER');
  private readonly range$ = toObservable(computed(() => ({ from: this.from(), to: this.to() })));

  readonly retry$ = new Subject<void>();

  readonly vm$ = combineLatest({ range: this.range$, basis: this.basis$ }).pipe(
    debounceTime(0),
    switchMap(({ range, basis }) =>
      loadState(
        () =>
          pollWhileRidesPending(() =>
            this.analytics.getIntensityDistribution(range.from, range.to, basis),
          ),
        this.retry$,
      ).pipe(map((state) => ({ basis, state }))),
    ),
    map(({ basis, state: { status, data } }) => {
      if (!data || totalSeconds(data.total) <= 0) return { basis, status, data: null };
      return {
        basis,
        status,
        data,
        shares: zoneShares(data.total),
        time: formatDuration(totalSeconds(data.total)),
        totalModel: data.total.model,
        usualModel: dominantModel(data.weeks),
        columns: weekColumns(data.weeks, formatWeek, (week) => this.weekTitle(week)),
      };
    }),
  );

  setBasis(basis: IntensityBasis): void {
    this.basis$.next(basis);
  }

  selectedColumn(columns: WeekColumn[]): WeekColumn | undefined {
    return columns.find((c) => c.weekStart === this.selectedWeek()) ?? columns.at(-1);
  }

  private weekTitle(week: Omit<WeekColumn, 'title'>): string {
    return this.translate.instant('TID.WEEK_READOUT', {
      date: week.label,
      time: formatDuration(week.seconds),
      ...week.shares,
      model: this.translate.instant(week.model ? `TID.MODEL_${week.model}` : 'TID.MODEL_NONE'),
    });
  }
}
