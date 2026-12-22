import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { VolumeEntry } from '../../../../services/analytics.service';
import { SessionData } from '../../../../models/session-types.model';
import { formatDayHeader } from '../../../../utils/date.utils';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric } from '../../../shared/volume-chart/volume-chart.utils';
import { WeekBoardComponent } from '../week-board/week-board.component';
import { sessionDuration } from '../coach-dashboard.utils';
import { sportShares } from './week-board.utils';
import { sportColor } from '../../../../utils/sport-color.util';

const RECENT_COUNT = 5;

/**
 * Default tab of an open athlete: the week plan, the weekly volume and the latest
 * sessions with the sport mix. Choosing a session opens its analysis.
 */
@Component({
  selector: 'app-athlete-overview-tab',
  standalone: true,
  imports: [
    DecimalPipe,
    PercentPipe,
    TranslatePipe,
    SportIconComponent,
    VolumeChartComponent,
    VolumeMetricToggleComponent,
    LoadErrorComponent,
    WeekBoardComponent,
  ],
  templateUrl: './athlete-overview-tab.component.html',
  styleUrl: './athlete-overview-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AthleteOverviewTabComponent {
  readonly weekStart = input.required<Date>();
  readonly weekLabel = input('');
  readonly schedule = input<ScheduledWorkout[] | null>(null);
  readonly schedulePhase = input<LoadPhase>('ready');
  readonly sessions = input<SessionData[] | null>(null);
  readonly sessionsPhase = input<LoadPhase>('ready');
  readonly volume = input<VolumeEntry[] | null>(null);
  readonly volumePhase = input<LoadPhase>('ready');

  /** The part to load again. */
  readonly retry = output<'schedule' | 'sessions' | 'volume'>();

  readonly navigateWeek = output<-1 | 1>();
  readonly assignWorkout = output<string | undefined>();
  readonly openWorkout = output<ScheduledWorkout>();
  readonly openSession = output<SessionData>();
  readonly seeAllSessions = output<void>();

  readonly volumeMetric = signal<VolumeMetric>('time');

  readonly recent = computed(() => (this.sessions() ?? []).slice(0, RECENT_COUNT));
  readonly shares = computed(() => sportShares(this.sessions() ?? []));
  readonly duration = sessionDuration;
  readonly day = formatDayHeader;
  readonly sportColor = sportColor;
}
