import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { VolumeEntry } from '../../../../services/analytics.service';
import { SessionData } from '../../../../models/session-types.model';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric } from '../../../shared/volume-chart/volume-chart.utils';
import { WeekBoardComponent } from '../week-board/week-board.component';
import { compactDuration, sportShares } from './week-board.utils';

const RECENT_COUNT = 5;

/**
 * Default tab of an open athlete: the week plan, the weekly volume and the latest
 * sessions with the sport mix. Choosing a session opens its analysis.
 */
@Component({
  selector: 'app-athlete-overview-tab',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    SportIconComponent,
    VolumeChartComponent,
    VolumeMetricToggleComponent,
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
  readonly sessions = input<SessionData[] | null>(null);
  readonly volume = input<VolumeEntry[] | null>(null);

  readonly navigateWeek = output<-1 | 1>();
  readonly assignWorkout = output<string | undefined>();
  readonly openSession = output<SessionData>();
  readonly seeAllSessions = output<void>();

  readonly volumeMetric = signal<VolumeMetric>('time');

  readonly recent = computed(() => (this.sessions() ?? []).slice(0, RECENT_COUNT));
  readonly shares = computed(() => sportShares(this.sessions() ?? []));
  readonly duration = compactDuration;
}
