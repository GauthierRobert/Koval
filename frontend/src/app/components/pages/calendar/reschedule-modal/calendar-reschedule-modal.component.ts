import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { buildRange, CalendarDay, shiftAnchor } from '../calendar.utils';
import { DayPipe } from '../../../shared/format/when.pipes';

/**
 * Moves a planned workout: one tap on a day of this week or the next does it (the toast has
 * "Undo"); any other date is picked, then confirmed.
 * (On desktop the quicker path is dragging the card to another day.)
 */
@Component({
  selector: 'app-calendar-reschedule-modal',
  standalone: true,
  imports: [DatePipe, DayPipe, TranslatePipe, ModalShellComponent, SaveErrorComponent],
  template: `
    <app-modal-shell
      [title]="labels().title | translate"
      [subtitle]="
        (workout().trainingTitle ||
          workout().title ||
          ('CALENDAR_WEEK.WORKOUT_FALLBACK_TITLE' | translate)) +
        ' · ' +
        (workout().scheduledDate | day)
      "
      size="sm"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <div class="modal-stack">
        <div class="move-days" role="group" [attr.aria-label]="labels().title | translate">
          @for (day of days(); track day.key) {
            @let isCurrent = day.key === workout().scheduledDate;
            <button
              type="button"
              class="move-day"
              [class.is-today]="day.isToday"
              [class.is-past]="day.isPast"
              [attr.aria-current]="isCurrent ? 'date' : null"
              [attr.aria-label]="day.date | date: 'fullDate'"
              [disabled]="saving() || (isCurrent && mode() === 'move')"
              (click)="pick(day.key)"
            >
              <span class="move-dow">{{ day.date | date: 'EEE' }}</span>
              <span class="move-num">{{ day.date | date: 'd' }}</span>
            </button>
          }
        </div>
        <div class="modal-field">
          <label for="move-other-date">{{ 'CALENDAR.MOVE_OTHER_DATE' | translate }}</label>
          <div class="move-other">
            <input
              type="date"
              id="move-other-date"
              data-testid="move-date-input"
              class="reschedule-date-input"
              [value]="target() ?? workout().scheduledDate"
              [attr.aria-invalid]="sameDay() ? 'true' : null"
              [attr.aria-describedby]="sameDay() ? 'move-same-day' : null"
              (change)="onDate($any($event.target).value)"
            />
            <button
              type="button"
              class="btn-ghost-neutral"
              data-testid="move-confirm"
              [disabled]="saving()"
              (click)="confirm()"
            >
              @if (saving()) {
                <span class="btn-spinner" aria-hidden="true"></span>
              }
              {{ labels().confirm | translate }}
            </button>
          </div>
        </div>
        @if (sameDay()) {
          <p class="modal-error" id="move-same-day" role="alert">
            {{ 'CALENDAR.MOVE_SAME_DAY' | translate }}
          </p>
        }
        @if (dragTip()) {
          <p class="modal-hint desktop-only">{{ labels().tip | translate }}</p>
        }
        <app-save-error [error]="saveError()" />
      </div>
    </app-modal-shell>
  `,
  styles: `
    .move-days {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 4px;
    }
    .move-day {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-height: 56px;
      padding: 8px 0;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-md);
      background: var(--overlay-3);
      color: var(--text-color);
      cursor: pointer;
      transition:
        background var(--transition-fast),
        border-color var(--transition-fast);
    }
    .move-day:hover:not(:disabled) {
      background: var(--overlay-8);
    }
    .move-other {
      display: flex;
      gap: var(--space-sm);
    }
    .move-other input {
      flex: 1;
      min-width: 0;
    }
    .move-day:disabled {
      color: var(--text-dim);
      background: var(--overlay-10);
      cursor: default;
    }
    .move-day.is-past .move-num {
      color: var(--text-muted);
    }
    .move-day.is-today .move-num {
      color: var(--accent-text);
    }
    .move-dow {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .move-num {
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
      font-variant-numeric: tabular-nums;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarRescheduleModalComponent {
  private readonly destroyRef = inject(DestroyRef);

  readonly workout = input.required<ScheduledWorkout>();
  /** `move` reschedules the workout; `copy` plans the same training again on the picked day. */
  readonly mode = input<'move' | 'copy'>('move');
  /** The drag-and-drop tip only holds where the workout's card can be dragged. */
  readonly dragTip = input(true);
  /**
   * Does the move: the dialog then stays open until it succeeded, and says why when it did not.
   * Without it, the day is only handed over in `picked`.
   */
  readonly save = input<
    ((workout: ScheduledWorkout, dateKey: string) => Observable<unknown>) | null
  >(null);
  readonly picked = output<string>();
  readonly closed = output<void>();

  /** The other date typed or picked, waiting for its button. */
  readonly target = signal<string | null>(null);
  /** Asked to move the workout to the day it already is on. */
  readonly sameDay = signal(false);
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);

  readonly labels = computed(() =>
    this.mode() === 'copy'
      ? { title: 'CALENDAR.COPY_TITLE', tip: 'CALENDAR.COPY_TIP', confirm: 'CALENDAR.COPY_CONFIRM' }
      : {
          title: 'CALENDAR.MOVE_TITLE',
          tip: 'CALENDAR.MOVE_TIP',
          confirm: 'CALENDAR.MOVE_CONFIRM',
        },
  );

  /** Two weeks, from the workout's own week, or from this one when it is already behind. */
  readonly days = computed<CalendarDay[]>(() => {
    const own = new Date(this.workout().scheduledDate + 'T00:00:00');
    const today = new Date();
    const first = buildRange('week', own > today ? own : today);
    return [...first.days, ...buildRange('week', shiftAnchor('week', first.days[0].date, 1)).days];
  });

  onDate(value: string): void {
    const sameDay = value === this.workout().scheduledDate && this.mode() === 'move';
    this.sameDay.set(false);
    this.target.set(value && !sameDay ? value : null);
  }

  confirm(): void {
    const target = this.target() ?? (this.mode() === 'copy' ? this.workout().scheduledDate : null);
    this.sameDay.set(!target);
    if (target) this.pick(target);
  }

  pick(dateKey: string): void {
    this.sameDay.set(false);
    const save = this.save();
    if (!save) return this.picked.emit(dateKey);
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    save(this.workout(), dateKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.closed.emit(),
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }
}
