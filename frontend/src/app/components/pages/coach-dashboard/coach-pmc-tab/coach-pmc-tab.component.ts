import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { PmcDataPoint } from '../../../../services/metrics.service';
import { RaceGoal } from '../../../../services/race-goal.service';
import { PmcChartComponent } from '../../../shared/pmc-chart/pmc-chart.component';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

/** PMC tab of the coach dashboard: the athlete's last 90 days plus the projection. */
@Component({
  selector: 'app-coach-pmc-tab',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    AsyncPipe,
    TranslatePipe,
    PmcChartComponent,
    ChartPanelSkeletonComponent,
  ],
  templateUrl: './coach-pmc-tab.component.html',
  styleUrl: './coach-pmc-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachPmcTabComponent {
  @Input({ required: true }) pmc$!: Observable<PmcDataPoint[]>;
  @Input({ required: true }) goals$!: Observable<RaceGoal[]>;

  @Input() phase: LoadPhase = 'loading';
  @Output() retry = new EventEmitter<void>();
  @Output() viewFullPmc = new EventEmitter<void>();
}
