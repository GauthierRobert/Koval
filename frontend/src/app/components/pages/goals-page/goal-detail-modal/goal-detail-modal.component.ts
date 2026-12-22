import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { GoalNextStepsComponent } from '../goal-next-steps/goal-next-steps.component';
import { GoalView, sportIcon } from '../goal-utils';
import { DayPipe } from '../../../shared/format/when.pipes';
import { TargetTimePipe } from '../../../shared/format/target-time.pipe';

/** One goal opened from the list, or just saved: its facts and what to do next. */
@Component({
  selector: 'app-goal-detail-modal',
  standalone: true,
  imports: [
    TargetTimePipe,
    DayPipe,
    TranslatePipe,
    ModalShellComponent,
    SportIconComponent,
    GoalNextStepsComponent,
  ],
  templateUrl: './goal-detail-modal.component.html',
  styleUrl: './goal-detail-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalDetailModalComponent {
  private readonly translate = inject(TranslateService);

  readonly view = input.required<GoalView>();
  readonly planId = input<string | null | undefined>(null);
  /** The goal was just created: say so. */
  readonly justSaved = input(false);
  readonly edit = output<RaceGoal>();
  readonly closed = output<void>();

  readonly sportIcon = sportIcon;

  countdown(days: number): string {
    const key = days === 0 ? 'GOALS.TODAY' : days === 1 ? 'GOALS.TOMORROW' : 'GOALS.IN_DAYS';
    return this.translate.instant(key, { days });
  }
}
