import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { buildRange } from '../calendar.utils';

/**
 * Moves a planned workout: one tap on a day of its week, or any date from the picker.
 * (On desktop the quicker path is dragging the card to another day.)
 */
@Component({
  selector: 'app-calendar-reschedule-modal',
  standalone: true,
  imports: [DatePipe, TranslatePipe, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="'CALENDAR.MOVE_TITLE' | translate"
      size="sm"
      [sheet]="true"
      (closed)="closed.emit()"
    >
      <p class="move-name">
        {{
          workout().trainingTitle ||
            workout().title ||
            ('CALENDAR_WEEK.WORKOUT_FALLBACK_TITLE' | translate)
        }}
      </p>
      <div class="move-days" role="group" [attr.aria-label]="'CALENDAR.MOVE_TITLE' | translate">
        @for (day of week(); track day.key) {
          <button
            type="button"
            class="move-day"
            [class.is-current]="day.key === workout().scheduledDate"
            [class.is-today]="day.isToday"
            [disabled]="day.key === workout().scheduledDate"
            (click)="picked.emit(day.key)"
          >
            <span class="move-dow">{{ day.date | date: 'EEE' }}</span>
            <span class="move-num">{{ day.date | date: 'd' }}</span>
          </button>
        }
      </div>
      <label class="move-other">
        <span>{{ 'CALENDAR.MOVE_OTHER_DATE' | translate }}</span>
        <input
          type="date"
          class="reschedule-date-input"
          [value]="workout().scheduledDate"
          (change)="onDate($any($event.target).value)"
        />
      </label>
      <p class="move-tip desktop-only">{{ 'CALENDAR.MOVE_TIP' | translate }}</p>
    </app-modal-shell>
  `,
  styles: `
    .move-name {
      margin: 0 0 var(--space-md);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .move-days {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 4px;
    }
    .move-day {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 8px 0;
      border: 1px solid var(--overlay-8);
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--text-color);
      cursor: pointer;
      transition:
        background var(--transition-fast),
        border-color var(--transition-fast);
    }
    .move-day:hover:not(:disabled) {
      background: var(--overlay-8);
      border-color: var(--overlay-15);
    }
    .move-day.is-current {
      background: var(--overlay-10);
      color: var(--text-dim);
      cursor: default;
    }
    .move-day.is-today .move-num {
      color: var(--accent-color);
    }
    .move-dow {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .move-num {
      font-size: var(--text-sm);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .move-other {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      margin-top: var(--space-md);
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .move-tip {
      margin: var(--space-md) 0 0;
      font-size: var(--text-xs);
      color: var(--text-dim);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarRescheduleModalComponent {
  readonly workout = input.required<ScheduledWorkout>();
  readonly picked = output<string>();
  readonly closed = output<void>();

  readonly week = computed(
    () => buildRange('week', new Date(this.workout().scheduledDate + 'T00:00:00')).days,
  );

  onDate(value: string): void {
    if (value && value !== this.workout().scheduledDate) this.picked.emit(value);
  }
}
