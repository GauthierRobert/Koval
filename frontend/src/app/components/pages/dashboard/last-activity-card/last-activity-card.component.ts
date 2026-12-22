import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import {
  SavedSession,
  sessionDistanceMeters,
  sessionMovingSeconds,
} from '../../../../services/history.service';
import { AuthService } from '../../../../services/auth.service';
import { FitRecord, MetricsService } from '../../../../services/metrics.service';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { SportType } from '../../../../services/zone';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionMiniChartComponent } from '../../session-analysis/session-chart/session-mini-chart.component';
import { buildSessionSeries, SessionSeries } from '../../session-analysis/analysis/series';
import { zonePaint, ZonePaint } from '../../session-analysis/analysis/zone-paint';
import { formatFixed, formatPaceWithUnit } from '../../../shared/format/format.utils';
import { formatDuration } from '../../../shared/format/format.utils';
import { sportColor } from '../../../../utils/sport-color.util';
import { uiLocale } from '../../../../utils/locale.util';

interface ChartData {
  series: SessionSeries;
  sportType: SportType;
  ftp: number | null;
  /** Zone colours of the power / pace lane; null without a threshold to rate against. */
  paint: ZonePaint | null;
  /** Main series (power / pace) has data; otherwise the chart falls back to heart rate. */
  primary: boolean;
}

export interface ActivityStat {
  labelKey: string;
  value: string;
  unit?: string;
}

@Component({
  selector: 'app-last-activity-card',
  standalone: true,
  imports: [CommonModule, TranslatePipe, SportIconComponent, SessionMiniChartComponent],
  templateUrl: './last-activity-card.component.html',
  styleUrl: './last-activity-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LastActivityCardComponent {
  private router = inject(Router);
  private metricsService = inject(MetricsService);
  private authService = inject(AuthService);
  private zoneCls = inject(ZoneClassificationService);

  private sessionSubject = new BehaviorSubject<SavedSession | null>(null);

  @Input() set session(value: SavedSession | null) {
    this.sessionSubject.next(value ?? null);
  }
  get session(): SavedSession | null {
    return this.sessionSubject.value;
  }

  private readonly showChartSubject = new BehaviorSubject(true);

  /** Without its chart the card downloads no recording. */
  @Input() set showChart(value: boolean) {
    this.showChartSubject.next(value);
  }

  session$: Observable<SavedSession | null> = this.sessionSubject.asObservable();

  /** FIT records of the session; null while they load. */
  private records$: Observable<FitRecord[] | null> = combineLatest([
    this.sessionSubject.pipe(
      distinctUntilChanged((a, b) => a?.fitFileId === b?.fitFileId && a?.id === b?.id),
    ),
    this.showChartSubject.pipe(distinctUntilChanged()),
  ]).pipe(
    switchMap(([s, wanted]) => {
      if (!wanted || !s?.fitFileId) return of([] as FitRecord[]);
      return this.metricsService.getCachedFitRecords(s.id).pipe(
        catchError(() => of([] as FitRecord[])),
        startWith(null),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  chartLoading$: Observable<boolean> = this.records$.pipe(map((records) => records === null));

  chart$: Observable<ChartData | null> = combineLatest([
    this.sessionSubject,
    this.records$,
    this.authService.user$,
  ]).pipe(
    map(([session, records, user]) => {
      if (!session || !records?.length) return null;
      const sport = this.resolveSport(session.sportType);
      const series = buildSessionSeries(records, sport);
      const primary = !!(series.metrics.power || series.metrics.speed);
      if (!primary && !series.metrics.hr) return null;
      // Same zones as the analysis page opens with: the sport's defaults on the athlete's threshold.
      const zones = this.zoneCls.resolveZonesAndReference(sport, user, null, []);
      const paint = zones
        ? zonePaint(this.zoneCls, sport, zones.zones, zones.referenceValue, series)
        : null;
      const ftp = sport === 'CYCLING' ? (user?.ftp ?? null) : null;
      return { series, sportType: sport, ftp, paint, primary };
    }),
  );

  stats$: Observable<ActivityStat[]> = this.sessionSubject.pipe(
    map((s) => (s ? buildActivityStats(s) : [])),
  );

  formatDate(date: Date): string {
    return new Date(date).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
  }

  readonly sportColor = sportColor;

  openAnalysis(session: SavedSession): void {
    this.router.navigate(['/history', session.id]);
  }

  private resolveSport(sport: SavedSession['sportType']): SportType {
    return sport === 'RUNNING' || sport === 'SWIMMING' ? sport : 'CYCLING';
  }
}

/** Headline numbers for the card, sport-aware; metrics the session lacks are left out. */
export function buildActivityStats(s: SavedSession): ActivityStat[] {
  const seconds = sessionMovingSeconds(s);
  const meters = sessionDistanceMeters(s);
  const stats: ActivityStat[] = [
    { labelKey: 'DASHBOARD.STATS_DURATION', value: seconds ? formatDuration(seconds) : '—' },
  ];
  if (meters > 0) {
    stats.push(
      s.sportType === 'SWIMMING'
        ? { labelKey: 'DASHBOARD.STATS_DISTANCE', value: `${Math.round(meters)}`, unit: 'm' }
        : {
            labelKey: 'DASHBOARD.STATS_DISTANCE',
            value: formatFixed(meters / 1000, 1),
            unit: 'km',
          },
    );
  }
  if (s.sportType === 'RUNNING' || s.sportType === 'SWIMMING') {
    if (meters > 0 && seconds > 0) {
      const per = s.sportType === 'SWIMMING' ? 100 : 1000;
      const pace = formatPaceWithUnit((seconds / meters) * per, s.sportType);
      const [value, unit] = pace.split('/');
      stats.push({ labelKey: 'DASHBOARD.STATS_AVG_PACE', value, unit: `/${unit}` });
    }
  } else if (s.avgPower > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_POWER',
      value: `${Math.round(s.avgPower)}`,
      unit: 'W',
    });
  } else if (meters > 0 && seconds > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_SPEED',
      value: formatFixed((meters / seconds) * 3.6, 1),
      unit: 'km/h',
    });
  }
  if (s.avgHR > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_HR',
      value: `${Math.round(s.avgHR)}`,
      unit: 'bpm',
    });
  }
  if (s.tss) {
    stats.push({ labelKey: 'DASHBOARD.STATS_TSS', value: `${Math.round(s.tss)}` });
  }
  return stats;
}
