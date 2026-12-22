import { TargetTimePipe } from '../../../shared/format/target-time.pipe';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { goalDate, RaceGoal } from '../../../../services/race-goal.service';
import { daysUntil as sharedDaysUntil } from '../../../shared/format/format.utils';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { DayPipe } from '../../../shared/format/when.pipes';

/** The athlete's race goals as cards, with a countdown to each race. */
@Component({
  selector: 'app-coach-goals-tab',
  standalone: true,
  imports: [
    TargetTimePipe,
    EmptyStateComponent,
    LoadErrorComponent,
    AsyncPipe,
    TranslatePipe,
    DayPipe,
  ],
  templateUrl: './coach-goals-tab.component.html',
  styleUrl: './coach-goals-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachGoalsTabComponent {
  @Input() athleteGoals$!: Observable<RaceGoal[]>;
  @Input() phase: LoadPhase = 'loading';
  @Output() retry = new EventEmitter<void>();

  readonly priorityTitleKey: Record<string, string> = {
    A: 'COACH_DASHBOARD.GOAL_PRIORITY_A_TITLE',
    B: 'COACH_DASHBOARD.GOAL_PRIORITY_B_TITLE',
    C: 'COACH_DASHBOARD.GOAL_PRIORITY_C_TITLE',
  };

  daysUntil(dateStr: string | undefined | null): number | null {
    return dateStr ? sharedDaysUntil(dateStr) : null;
  }

  goalDate(goal: RaceGoal): string | undefined {
    return goalDate(goal);
  }
}
