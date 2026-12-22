import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { uiLocale } from '../../../../../../utils/locale.util';
import { combineLatest, map } from 'rxjs';
import {
  canManageClub,
  ClubDetail,
  ClubExtendedStats,
  WeeklyTrend,
} from '../../../../../../services/club.service';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { EmptyStateComponent } from '../../../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../../shared/load-error/load-error.component';
import { EngagementInsightsPanelComponent } from '../club-members-tab/engagement-insights-panel/engagement-insights-panel.component';
import { RecurringAttendanceComponent } from './recurring-attendance/recurring-attendance.component';
import { DurationPipe } from '../../../../../shared/format/duration.pipe';
import { formatDuration } from '../../../../../shared/format/format.utils';
import { parseServerDay } from '../../../../../../utils/server-text/server-date.util';
import { formatDayHeader, formatWeekRange } from '../../../../../../utils/date.utils';
import { sportColor } from '../../../../../../utils/sport-color.util';

type TrendKey = 'totalTss' | 'totalHours' | 'sessionCount' | 'attendanceRate' | 'signUpRate';

const RATE_KEYS: ReadonlySet<TrendKey> = new Set<TrendKey>(['attendanceRate', 'signUpRate']);

interface TrendBar {
  /** First day of the week, for the axis. */
  label: string;
  /** The whole week. */
  week: string;
  value: number;
  display: string;
  height: number;
}

interface SportShare {
  sport: string;
  pct: number;
  km: number | null;
  color: string;
}

@Component({
  selector: 'app-club-stats-tab',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    EmptyStateComponent,
    EngagementInsightsPanelComponent,
    LoadErrorComponent,
    RecurringAttendanceComponent,
    DurationPipe,
  ],
  templateUrl: './club-stats-tab.component.html',
  styleUrl: './club-stats-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubStatsTabComponent {
  @Input() club!: ClubDetail;

  private clubFeedService = inject(ClubFeedService);

  readonly vm$ = combineLatest([
    this.clubFeedService.extendedStats$,
    this.clubFeedService.extendedStatsPhase$,
  ]).pipe(
    map(([stats, phase]) => ({
      phase,
      stats,
      sports: stats ? this.sportShares(stats) : [],
      trends: stats ? this.trendCharts(stats.weeklyTrends ?? []) : [],
      hasData: !!stats && this.hasActivity(stats),
      // Arrays are always sent by the API; default them so a partial payload can't crash the view.
      recurring: stats?.recurringAttendance ?? [],
      mostActive: stats?.mostActiveMembers ?? [],
    })),
  );

  readonly trendLabels: Record<TrendKey, string> = {
    totalTss: 'CLUB_STATS.TOTAL_TSS',
    totalHours: 'CLUB_STATS.TRAINING_TIME',
    sessionCount: 'CLUB_STATS.STAT_SESSIONS',
    attendanceRate: 'CLUB_STATS.ATTENDANCE_RATE',
    signUpRate: 'CLUB_STATS.SIGN_UP_RATE',
  };

  reload(): void {
    this.clubFeedService.loadExtendedStats(this.club.id);
  }

  get canSeeInsights(): boolean {
    return canManageClub(this.club?.currentMemberRole);
  }

  private hasActivity(s: ClubExtendedStats): boolean {
    return (
      s.totalSessions > 0 ||
      s.totalDurationHours > 0 ||
      (s.recurringAttendance ?? []).length > 0 ||
      (s.weeklyTrends ?? []).some((w) => w.sessionCount > 0)
    );
  }

  private sportShares(s: ClubExtendedStats): SportShare[] {
    const km: Record<string, number> = {
      CYCLING: s.totalBikeKm,
      RUNNING: s.totalRunKm,
      SWIMMING: s.totalSwimKm,
    };
    return Object.entries(s.sportDistribution ?? {})
      .filter(([, pct]) => pct > 0)
      .sort(([, a], [, b]) => b - a)
      .map(([sport, pct]) => ({
        sport,
        pct,
        km: km[sport] ?? null,
        color: sportColor(sport),
      }));
  }

  private trendCharts(
    trends: WeeklyTrend[],
  ): Array<{ key: TrendKey; bars: TrendBar[]; delta: number | null; unit: '%' | 'pt' }> {
    if (!trends.length) return [];
    const keys: TrendKey[] = ['totalHours', 'sessionCount', 'totalTss', 'attendanceRate'];
    if (trends.some((t) => t.signUpRate != null)) keys.push('signUpRate');
    return keys.map((key) => {
      const max = RATE_KEYS.has(key) ? 1 : Math.max(...trends.map((t) => t[key] ?? 0), 0) || 1;
      return {
        key,
        delta: this.weekOverWeek(trends, key),
        unit: RATE_KEYS.has(key) ? 'pt' : '%',
        bars: trends.map((t) => ({
          ...weekTexts(t.weekLabel),
          value: t[key] ?? 0,
          display: this.formatTrend(key, t[key] ?? 0),
          // Keep a sliver visible for zero weeks so the baseline reads as data, not a gap.
          height: Math.max(((t[key] ?? 0) / max) * 100, 2),
        })),
      };
    });
  }

  /** Last week vs the one before: % change, or percentage points for attendance. */
  private weekOverWeek(trends: WeeklyTrend[], key: TrendKey): number | null {
    if (trends.length < 2) return null;
    const cur = trends[trends.length - 1][key] ?? 0;
    const prev = trends[trends.length - 2][key] ?? 0;
    if (RATE_KEYS.has(key)) return Math.round((cur - prev) * 100);
    if (!prev) return null;
    return Math.round(((cur - prev) / prev) * 100);
  }

  private formatTrend(key: TrendKey, v: number): string {
    if (RATE_KEYS.has(key)) return v.toLocaleString(uiLocale(), { style: 'percent' });
    if (key === 'totalHours') return formatDuration(v * 3600);
    return Math.round(v).toLocaleString(uiLocale());
  }
}

/** "10 Nov - 16 Nov", as the API writes a week, in the words of the app. */
function weekTexts(label: string): Pick<TrendBar, 'label' | 'week'> {
  const start = parseServerDay(label);
  if (!start) return { label, week: label };
  return { label: formatDayHeader(start, 'date'), week: formatWeekRange(start) };
}
