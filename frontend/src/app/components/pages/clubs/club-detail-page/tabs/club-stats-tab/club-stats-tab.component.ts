import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import {
  canManageClub,
  ClubDetail,
  ClubExtendedStats,
} from '../../../../../../services/club.service';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { EmptyStateComponent } from '../../../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../../shared/load-error/load-error.component';
import { EngagementInsightsPanelComponent } from '../club-members-tab/engagement-insights-panel/engagement-insights-panel.component';
import { RecurringAttendanceComponent } from './recurring-attendance/recurring-attendance.component';
import { DurationPipe } from '../../../../../shared/format/duration.pipe';
import { TrendCardComponent } from './trend-card/trend-card.component';
import { attendanceCards, weekCards } from './trend-card/trend-cards';
import { sportColor } from '../../../../../../utils/sport-color.util';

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
    TrendCardComponent,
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
      week: stats ? weekCards(stats) : [],
      attendance: stats ? attendanceCards(stats) : [],
      hasData: !!stats && this.hasActivity(stats),
      // Arrays are always sent by the API; default them so a partial payload can't crash the view.
      recurring: stats?.recurringAttendance ?? [],
      mostActive: stats?.mostActiveMembers ?? [],
    })),
  );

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
}
