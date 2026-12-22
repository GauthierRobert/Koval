import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { Training, TRAINING_TYPE_COLORS } from '../../../../models/training.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { DurationPipe } from '../../../shared/format/duration.pipe';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';

/** One workout on a day of a plan week: what it is, what became of it, and its actions. */
@Component({
  selector: 'app-plan-workout-card',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DurationPipe,
    IconComponent,
    SportIconComponent,
    TranslatePipe,
  ],
  templateUrl: './plan-workout-card.component.html',
  styleUrl: './plan-workout-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'workout-card',
    '[style.--type-color]': 'typeColor()',
    '[attr.data-status]': 'status()',
  },
})
export class PlanWorkoutCardComponent {
  /** From the library: unknown while it loads, or once the workout was deleted. */
  readonly training = input<Training>();
  /** The athlete's calendar entry, once the plan put one there. */
  readonly scheduled = input<ScheduledWorkout | null>(null);
  /** Done, missed or skipped; null while it is still to do. */
  readonly status = input<string | null>(null);
  /** Translation key of the name shown when neither knows it. */
  readonly unknownName = input.required<string>();
  readonly editable = input(false);
  readonly canMoveBefore = input(false);
  readonly canMoveAfter = input(false);

  readonly opened = output<void>();
  readonly changed = output<void>();
  /** Moved by one day from the menu, for those who do not drag. */
  readonly shifted = output<-1 | 1>();
  readonly removed = output<void>();

  readonly menuPositions = MENU_BELOW_END;
  readonly typeColor = computed(() => {
    const type = this.training()?.trainingType;
    return type ? TRAINING_TYPE_COLORS[type] : 'var(--text-dim)';
  });
}
