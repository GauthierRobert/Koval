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
import { LoadState } from '../../../../utils/load-state.util';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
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
  imports: [LoadErrorComponent, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  templateUrl: './plan-start-dialog.component.html',
  styleUrl: './plan-start-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanStartDialogComponent {
  readonly plan = input.required<TrainingPlan>();
  /** Week a paused plan stopped in. */
  readonly stoppedWeek = input(1);
  /** Athletes a coach may assign the plan to; null for an athlete, who trains alone. */
  readonly athletes = input<LoadState<User[]> | null>(null);
  readonly saving = input(false);
  readonly error = input<unknown>(null);
  readonly confirmed = output<PlanStart>();
  readonly retryAthletes = output<void>();
  readonly closed = output<void>();

  readonly resuming = computed(() => this.plan().status === 'PAUSED');
  readonly week = linkedSignal(() => (this.resuming() ? this.stoppedWeek() : 1));
  /** Next Monday: a full first week, and never a second copy of a workout still planned today. */
  readonly date = signal(shiftKey(mondayOf(toDateKey(new Date())), 7));
  readonly thisMonday = mondayOf(toDateKey(new Date()));
  readonly roster = computed(() => this.athletes()?.data ?? []);
  readonly selected = linkedSignal<string[]>(() => this.plan().athleteIds ?? []);
  /** Confirmed once: what is missing is said from then on. */
  readonly checked = signal(false);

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
  readonly missing = computed<'date' | 'athletes' | null>(() => {
    if (!this.date()) return 'date';
    const nobody = !this.selected().length;
    return this.roster().length && this.plan().athleteIds?.length && nobody ? 'athletes' : null;
  });

  toggle(id: string): void {
    this.selected.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  confirm(dateField: HTMLElement): void {
    if (this.saving()) return;
    this.checked.set(true);
    const missing = this.missing();
    if (missing === 'date') dateField.focus();
    if (missing) return;
    this.confirmed.emit({
      startDate: this.resuming() ? startDateFor(this.date(), this.week()) : this.date(),
      athleteIds: this.roster().length ? this.selected() : [],
    });
  }
}
