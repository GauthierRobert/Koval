import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Subject } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { PerformanceAnalyticsService } from '../../../../../services/performance-analytics.service';
import { loadState } from '../../../../../utils/load-state.util';
import { LoadErrorComponent } from '../../../../shared/load-error/load-error.component';
import { toDateKey } from '../../../../../utils/date.utils';
import { pollWhileRidesPending } from '../../poll-pending.util';
import { PeriodPickerComponent } from '../../period-picker/period-picker.component';
import { PeriodDays } from '../../period-picker/period';
import { CpHistoryChartComponent } from './cp-history-chart/cp-history-chart.component';
import { DurabilityPanelComponent } from './durability-panel/durability-panel.component';
import { cpChange, durabilityDrop } from './power-trends.utils';

/** Calendar months drawn for each window. */
const MONTHS: Partial<Record<PeriodDays, number>> = { 182: 6, 365: 12, 730: 24 };

/** Power over time: monthly critical power and W′, and durability, over 6 to 24 months. */
@Component({
  selector: 'app-power-trends',
  standalone: true,
  imports: [
    AsyncPipe,
    DecimalPipe,
    TranslatePipe,
    CpHistoryChartComponent,
    DurabilityPanelComponent,
    LoadErrorComponent,
    PeriodPickerComponent,
  ],
  templateUrl: './power-trends.component.html',
  styleUrl: './power-trends.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerTrendsComponent {
  private readonly analytics = inject(PerformanceAnalyticsService);

  /** The saved FTP, to say how CP compares with it. */
  readonly ftp = input<number | null>(null);

  readonly spans: readonly PeriodDays[] = [182, 365, 730];
  readonly span$ = new BehaviorSubject<PeriodDays>(365);

  readonly retryCp$ = new Subject<void>();
  readonly retryDurability$ = new Subject<void>();

  readonly vm$ = this.span$.pipe(
    switchMap((span) => {
      const months = MONTHS[span] ?? 12;
      const to = new Date();
      const from = new Date(to.getFullYear(), to.getMonth() - (months - 1), 1);
      const range = [toDateKey(from), toDateKey(to)] as const;
      return combineLatest({
        cp: loadState(
          () => pollWhileRidesPending(() => this.analytics.getCriticalPowerHistory(...range)),
          this.retryCp$,
        ),
        durability: loadState(
          () => pollWhileRidesPending(() => this.analytics.getDurability(...range)),
          this.retryDurability$,
        ),
      }).pipe(
        map(({ cp, durability }) => ({
          cpStatus: cp.status,
          cp: cp.data,
          durabilityStatus: durability.status,
          durability: durability.data,
          change: cp.data ? cpChange(cp.data.months) : null,
          drop: durability.data ? durabilityDrop(durability.data.levels) : null,
          latestCp: cp.data
            ? ([...cp.data.months].reverse().find((p) => p.cp !== null)?.cp ?? null)
            : null,
          pending: Math.max(cp.data?.pendingRides ?? 0, durability.data?.pendingRides ?? 0),
        })),
      );
    }),
  );

  setSpan(span: PeriodDays): void {
    this.span$.next(span);
  }
}
