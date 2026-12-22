import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { buildRange, CalendarDay, shiftAnchor } from '../calendar.utils';

/**
 * Moves a planned workout: pick a day of this week or the next (or any date), then confirm.
 * (On desktop the quicker path is dragging the card to another day.)
 */
@Component({
  selector: 'app-calendar-reschedule-modal',
  standalone: true,
  imports: [DatePipe, TranslatePipe, ModalShellComponent],
  template: `
    <app-modal-shell
      #modal
      [title]="labels().title | translate"
      [subtitle]="
        (workout().trainingTitle ||
          workout().title ||
          ('CALENDAR_WEEK.WORKOUT_FALLBACK_TITLE' | translate)) +
        ' · ' +
        (workout().scheduledDate | date: 'EEE d MMM')
      "
      size="sm"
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
              [attr.aria-pressed]="day.key === target()"
              [attr.aria-current]="isCurrent ? 'date' : null"
              [attr.aria-label]="day.date | date: 'fullDate'"
              [disabled]="isCurrent && mode() === 'move'"
              (click)="target.set(day.key)"
            >
              <span class="move-dow">{{ day.date | date: 'EEE' }}</span>
              <span class="move-num">{{ day.date | date: 'd' }}</span>
            </button>
          }
        </div>
        <label class="modal-field">
          <span>{{ 'CALENDAR.MOVE_OTHER_DATE' | translate }}</span>
          <input
            type="date"
            data-testid="move-date-input"
            class="reschedule-date-input"
            [value]="target() ?? workout().scheduledDate"
            (change)="onDate($any($event.target).value)"
          />
        </label>
        <p class="modal-hint desktop-only">{{ labels().tip | translate }}</p>
      </div>

      <div modal-footer>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button type="button" class="btn-primary" [disabled]="!target()" (click)="confirm()">
          {{ labels().confirm | translate }}
        </button>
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
    .move-day[aria-pressed='true'] {
      background: var(--accent-subtle);
      border-color: var(--accent-border);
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
  readonly workout = input.required<ScheduledWorkout>();
  /** `move` reschedules the workout; `copy` plans the same training again on the picked day. */
  readonly mode = input<'move' | 'copy'>('move');
  readonly picked = output<string>();
  readonly closed = output<void>();

  /** The day the workout will move (or be copied) to, once the user picked one. */
  readonly target = signal<string | null>(null);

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
    this.target.set(value && !sameDay ? value : null);
  }

  confirm(): void {
    const target = this.target();
    if (target) this.picked.emit(target);
  }
}
