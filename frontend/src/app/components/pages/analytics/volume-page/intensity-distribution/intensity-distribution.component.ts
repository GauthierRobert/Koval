import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, of } from 'rxjs';
import { catchError, debounceTime, map, startWith, switchMap } from 'rxjs/operators';
import {
  IntensityBasis,
  IntensityDistribution,
  IntensityModel,
  PerformanceAnalyticsService,
} from '../../../../../services/performance-analytics.service';
import { uiLocale } from '../../../../../utils/locale.util';
import { pollWhileRidesPending } from '../../poll-pending.util';
import {
  dominantModel,
  totalSeconds,
  weekColumns,
  zoneShares,
} from './intensity-distribution.utils';

const formatWeek = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });

/**
 * Training intensity distribution: time below, between and above the two thresholds, for the
 * whole range and week by week, named after the model it fits (polarized, pyramidal...).
 */
@Component({
  selector: 'app-intensity-distribution',
  standalone: true,
  imports: [AsyncPipe, DecimalPipe, TranslatePipe],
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

  readonly basis$ = new BehaviorSubject<IntensityBasis>('POWER');
  private readonly range$ = toObservable(computed(() => ({ from: this.from(), to: this.to() })));

  readonly vm$ = combineLatest({ range: this.range$, basis: this.basis$ }).pipe(
    debounceTime(0),
    switchMap(({ range, basis }) =>
      !range.from || !range.to || range.from > range.to
        ? of({ basis, data: null as IntensityDistribution | null, loading: false })
        : pollWhileRidesPending(() =>
            this.analytics.getIntensityDistribution(range.from, range.to, basis),
          ).pipe(
            map((data) => ({ basis, data: data as IntensityDistribution | null, loading: false })),
            catchError(() =>
              of({ basis, data: null as IntensityDistribution | null, loading: false }),
            ),
            startWith({ basis, data: null as IntensityDistribution | null, loading: true }),
          ),
    ),
    map(({ basis, data, loading }) => {
      if (!data) return { basis, loading, empty: !loading, data: null };
      const hasData = totalSeconds(data.total) > 0;
      return {
        basis,
        loading: false,
        empty: !hasData,
        data,
        shares: zoneShares(data.total),
        hours: Math.round((totalSeconds(data.total) / 3600) * 10) / 10,
        totalModel: data.total.model,
        usualModel: dominantModel(data.weeks),
        columns: weekColumns(data.weeks, formatWeek, (m) => this.modelLabel(m)),
      };
    }),
  );

  setBasis(basis: IntensityBasis): void {
    this.basis$.next(basis);
  }

  private modelLabel(model: IntensityModel | null): string {
    return this.translate.instant(model ? `TID.MODEL_${model}` : 'TID.MODEL_NONE');
  }
}
