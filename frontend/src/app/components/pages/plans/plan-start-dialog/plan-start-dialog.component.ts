import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';
import { User } from '../../../../models/user.model';
import { formatDayHeader, toDateKey } from '../../../../utils/date.utils';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { mondayOf, planEnd, shiftKey, startDateFor, workoutsBetween } from '../plan-status';

export interface PlanStart {
  startDate: string;
  athleteIds: string[];
}

/**
 * Puts a plan on the calendar: when it starts and, for a coach, for whom. Resuming a paused plan
 * asks which week to pick up, since the plan would otherwise start over at week 1.
 */
@Component({
  selector: 'app-plan-start-dialog',
  standalone: true,
  imports: [ModalShellComponent, TranslatePipe],
  templateUrl: './plan-start-dialog.component.html',
  styleUrl: './plan-start-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanStartDialogComponent {
  readonly plan = input.required<TrainingPlan>();
  /** Week a paused plan stopped in. */
  readonly stoppedWeek = input(1);
  /** Athletes a coach may assign the plan to. */
  readonly athletes = input<User[]>([]);
  readonly confirmed = output<PlanStart>();
  readonly closed = output<void>();

  readonly resuming = computed(() => this.plan().status === 'PAUSED');
  readonly week = linkedSignal(() => (this.resuming() ? this.stoppedWeek() : 1));
  /** Next Monday: a full first week, and never a second copy of a workout still planned today. */
  readonly date = signal(shiftKey(mondayOf(toDateKey(new Date())), 7));
  readonly thisMonday = mondayOf(toDateKey(new Date()));
  readonly selected = linkedSignal<string[]>(() => this.plan().athleteIds ?? []);

  /** First and last day of what goes on the calendar. */
  readonly span = computed(() => {
    if (!this.date()) return null;
    return {
      start: formatDayHeader(mondayOf(this.date())),
      end: formatDayHeader(
        planEnd(startDateFor(this.date(), this.week()), this.plan().weeks.length),
      ),
      before: this.resuming()
        ? workoutsBetween(
            this.plan(),
            startDateFor(this.date(), this.week()),
            toDateKey(new Date()),
            mondayOf(this.date()),
          )
        : 0,
    };
  });

  /** The backend keeps the current athletes when none is sent, so "nobody" is not a choice. */
  readonly ready = computed(
    () =>
      !!this.date() &&
      (!this.athletes().length || !this.plan().athleteIds?.length || this.selected().length > 0),
  );

  toggle(id: string): void {
    this.selected.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  confirm(): void {
    if (!this.ready()) return;
    this.confirmed.emit({
      startDate: this.resuming() ? startDateFor(this.date(), this.week()) : this.date(),
      athleteIds: this.athletes().length ? this.selected() : [],
    });
  }
}
