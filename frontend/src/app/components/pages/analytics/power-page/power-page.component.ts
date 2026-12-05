import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { AnalyticsService, PowerRecord } from '../../../../services/analytics.service';
import { AuthService } from '../../../../services/auth.service';
import { toDateKey } from '../../../../utils/date.utils';
import { uiLocale } from '../../../../utils/locale.util';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { PowerCurvePlotComponent } from './power-curve-plot/power-curve-plot.component';
import { PowerRecordsTableComponent } from './power-records-table/power-records-table.component';
import { FtpSuggestion, PowerInsightsComponent } from './power-insights/power-insights.component';
import {
  fatigueResistance,
  fitCriticalPower,
  ftpFromTwentyMinutes,
  RecordRow,
  recordRows,
  shouldSuggestFtp,
} from './power-profile.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

type Period = 'D42' | 'D90' | 'YEAR';
type Unit = 'W' | 'WKG';

const ALL_TIME_FROM = '2020-01-01';

const periodStart = (p: Period): string => {
  const d = new Date();
  if (p === 'YEAR') return `${d.getFullYear()}-01-01`;
  d.setDate(d.getDate() - (p === 'D42' ? 41 : 89));
  return toDateKey(d);
};

const formatDay = (date: string | null | undefined) =>
  date
    ? new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
        day: 'numeric',
        month: 'short',
      })
    : '';

/**
 * Power: the best-power curve of a period against the all-time best, the records behind it
 * (selecting a row marks it on the curve) and what the curve implies for FTP, CP and W′.
 */
@Component({
  selector: 'app-power-page',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    ChartPanelSkeletonComponent,
    PowerCurvePlotComponent,
    PowerRecordsTableComponent,
    PowerInsightsComponent,
  ],
  templateUrl: './power-page.component.html',
  styleUrl: './power-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerPageComponent {
  private analytics = inject(AnalyticsService);
  private auth = inject(AuthService);

  readonly periods: { id: Period; key: string }[] = [
    { id: 'D42', key: 'POWER.PERIOD_D42' },
    { id: 'D90', key: 'POWER.PERIOD_D90' },
    { id: 'YEAR', key: 'POWER.PERIOD_YEAR' },
  ];

  private readonly period$ = new BehaviorSubject<Period>('D42');
  private readonly unit$ = new BehaviorSubject<Unit>('W');
  private readonly selected$ = new BehaviorSubject<number>(1200);

  private readonly today = toDateKey(new Date());

  /** `null` while loading. */
  private readonly allTime$: Observable<PowerRecord[] | null> = this.analytics
    .getPowerRecords(ALL_TIME_FROM, this.today)
    .pipe(
      catchError(() => of([] as PowerRecord[])),
      startWith(null),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  private readonly periodRecords$: Observable<PowerRecord[]> = this.period$.pipe(
    switchMap((p) =>
      this.analytics
        .getPowerRecords(periodStart(p), this.today)
        .pipe(catchError(() => of([] as PowerRecord[]))),
    ),
  );

  readonly vm$ = combineLatest({
    all: this.allTime$,
    period: this.periodRecords$,
    periodId: this.period$,
    unit: this.unit$,
    selected: this.selected$,
    user: this.auth.user$,
  }).pipe(
    map(({ all, period, periodId, unit, selected, user }) => {
      if (all === null) return { loading: true as const, empty: false as const };
      if (!all.length) return { loading: false as const, empty: true as const };
      const rows = recordRows(all, period);
      const weight = user?.weightKg ?? null;
      const ftp = user?.ftp ?? null;
      const twenty = ftpFromTwentyMinutes(period);
      const suggestion: FtpSuggestion | null =
        twenty && shouldSuggestFtp(twenty.ftp, ftp)
          ? {
              ftp: twenty.ftp,
              twentyMinWatts: twenty.record.watts,
              date: formatDay(twenty.record.date),
            }
          : null;
      return {
        loading: false as const,
        empty: false as const,
        all,
        period,
        rows,
        periodId,
        periodKey: this.periods.find((p) => p.id === periodId)!.key,
        unit,
        weight,
        perKg: unit === 'WKG' && weight ? weight : null,
        ftp,
        selected: all.some((r) => r.durationSeconds === selected)
          ? selected
          : all[all.length - 1].durationSeconds,
        headline: this.headline(rows, period.length > 0),
        suggestion,
        criticalPower: fitCriticalPower(all),
        fri: fatigueResistance(all),
      };
    }),
  );

  selectPeriod(p: Period): void {
    this.period$.next(p);
  }

  selectUnit(u: Unit): void {
    this.unit$.next(u);
  }

  selectDuration(d: number): void {
    this.selected$.next(d);
  }

  /** A translation key and its params summing up the period against the all-time bests. */
  private headline(
    rows: RecordRow[],
    hasPeriod: boolean,
  ): { key: string; params: Record<string, unknown> }[] {
    if (!hasPeriod) return [{ key: 'POWER.HEADLINE_NO_RIDES', params: {} }];
    const out: { key: string; params: Record<string, unknown> }[] = [];
    const fresh = rows.filter((r) => r.isNew);
    if (fresh.length) {
      out.push({
        key: fresh.length === 1 ? 'POWER.HEADLINE_NEW_ONE' : 'POWER.HEADLINE_NEW_MANY',
        params: { count: fresh.length, list: fresh.map((r) => r.label).join(', ') },
      });
    } else {
      const closest = rows
        .filter((r) => r.ratio !== null)
        .reduce<RecordRow | null>((a, b) => (!a || b.ratio! > a.ratio! ? b : a), null);
      if (closest) {
        out.push({
          key: 'POWER.HEADLINE_CLOSEST',
          params: { duration: closest.label, pct: Math.round(closest.ratio! * 100) },
        });
      }
    }
    const sprint = rows.find((r) => r.duration === 5);
    if (sprint?.ratio != null && sprint.ratio < 0.93) {
      out.push({
        key: 'POWER.HEADLINE_SPRINT_OFF',
        params: { pct: Math.round((1 - sprint.ratio) * 100) },
      });
    }
    return out;
  }
}
