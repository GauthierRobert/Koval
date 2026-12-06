import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import {
  CriticalPowerHistory,
  Durability,
  PerformanceAnalyticsService,
} from '../../../../../services/performance-analytics.service';
import { toDateKey } from '../../../../../utils/date.utils';
import { pollWhileRidesPending } from '../../poll-pending.util';
import { CpHistoryChartComponent } from './cp-history-chart/cp-history-chart.component';
import { DurabilityPanelComponent } from './durability-panel/durability-panel.component';
import { cpChange } from './power-trends.utils';

type Months = 6 | 12 | 24;

/** Power over time: monthly critical power and W′, and durability, over 6 to 24 months. */
@Component({
  selector: 'app-power-trends',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, CpHistoryChartComponent, DurabilityPanelComponent],
  templateUrl: './power-trends.component.html',
  styleUrl: './power-trends.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerTrendsComponent {
  private readonly analytics = inject(PerformanceAnalyticsService);

  /** The saved FTP, to say how CP compares with it. */
  readonly ftp = input<number | null>(null);

  readonly spans: { months: Months; key: string }[] = [
    { months: 6, key: 'POWER_TRENDS.SPAN_6' },
    { months: 12, key: 'POWER_TRENDS.SPAN_12' },
    { months: 24, key: 'POWER_TRENDS.SPAN_24' },
  ];
  readonly span$ = new BehaviorSubject<Months>(12);

  readonly vm$ = this.span$.pipe(
    switchMap((months) => {
      const to = new Date();
      const from = new Date(to.getFullYear(), to.getMonth() - (months - 1), 1);
      const range = [toDateKey(from), toDateKey(to)] as const;
      return combineLatest({
        cp: pollWhileRidesPending(() => this.analytics.getCriticalPowerHistory(...range)).pipe(
          catchError(() => of(null as CriticalPowerHistory | null)),
        ),
        durability: pollWhileRidesPending(() => this.analytics.getDurability(...range)).pipe(
          catchError(() => of(null as Durability | null)),
        ),
      }).pipe(
        map(({ cp, durability }) => ({
          months,
          loading: false,
          cp,
          durability,
          change: cp ? cpChange(cp.months) : null,
          latestCp: cp ? ([...cp.months].reverse().find((p) => p.cp !== null)?.cp ?? null) : null,
          pending: Math.max(cp?.pendingRides ?? 0, durability?.pendingRides ?? 0),
        })),
        startWith({
          months,
          loading: true,
          cp: null,
          durability: null,
          change: null,
          latestCp: null,
          pending: 0,
        }),
      );
    }),
  );

  setSpan(months: Months): void {
    this.span$.next(months);
  }
}
