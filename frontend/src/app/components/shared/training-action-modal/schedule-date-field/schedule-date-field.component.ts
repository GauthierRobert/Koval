import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../icon/icon.component';
import { toDateKey } from '../../../../utils/date.utils';

/** Date input with one-tap shortcuts (today, tomorrow, next Monday). */
@Component({
  selector: 'app-schedule-date-field',
  standalone: true,
  imports: [DatePipe, IconComponent, TranslatePipe],
  template: `
    @if (known && !editing()) {
      <div class="date-known">
        <svg appIcon="calendar" width="16" height="16" aria-hidden="true"></svg>
        <span class="date-text">{{ date + 'T00:00:00' | date: 'EEEE d MMMM' }}</span>
        <button
          type="button"
          class="btn-ghost-neutral small"
          data-testid="change-day"
          [disabled]="disabled"
          (click)="editing.set(true)"
        >
          {{ 'TRAINING_ACTION.BTN_CHANGE_DAY' | translate }}
        </button>
      </div>
    } @else {
      <div class="modal-field">
        <label for="ta-date">{{ 'TRAINING_ACTION.LABEL_DATE' | translate }}</label>
        <div
          class="date-shortcuts"
          role="group"
          [attr.aria-label]="'TRAINING_ACTION.LABEL_DATE' | translate"
        >
          @for (d of shortcuts; track d.key) {
            <button
              type="button"
              class="date-chip"
              [attr.aria-pressed]="date === d.date"
              [disabled]="disabled"
              (click)="dateChange.emit(d.date)"
            >
              {{ d.key | translate }}
            </button>
          }
        </div>
        <input
          id="ta-date"
          type="date"
          required
          [value]="date"
          [disabled]="disabled"
          data-testid="form-date-picker"
          [attr.aria-invalid]="missing ? 'true' : null"
          (input)="dateChange.emit($any($event.target).value)"
        />
        @if (missing) {
          <p class="modal-error" role="alert">{{ 'TRAINING_ACTION.NEED_DATE' | translate }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .date-known {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
    }

    .date-known svg {
      flex: none;
      color: var(--text-muted);
    }

    .date-text {
      display: block;
      flex: 1;
      min-width: 0;
    }

    /* Capital on the weekday, which French writes in lower case. */
    .date-text::first-letter {
      text-transform: uppercase;
    }

    .date-shortcuts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-sm);
    }

    .date-chip {
      min-height: var(--touch-target-min);
      padding: 0 var(--space-md);
      border: 1px solid var(--glass-border);
      border-radius: 999px;
      background: var(--overlay-3);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      cursor: pointer;
      transition:
        background var(--transition-fast),
        color var(--transition-fast),
        border-color var(--transition-fast);
    }

    .date-chip:hover:not(:disabled) {
      color: var(--text-color);
      background: var(--overlay-8);
    }

    .date-chip[aria-pressed='true'] {
      border-color: var(--accent-border);
      background: var(--accent-subtle);
      color: var(--accent-text, var(--accent-color));
    }

    .date-chip:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleDateFieldComponent {
  @Input() date = '';
  @Input() disabled = false;
  /** The day was chosen before the dialog opened: shown as text, with a way to change it. */
  @Input() known = false;
  /** Confirming was tried without a day. */
  @Input() missing = false;
  @Output() dateChange = new EventEmitter<string>();

  readonly editing = signal(false);

  /** Computed once per open: the modal is short-lived, so "today" cannot go stale. */
  readonly shortcuts = buildShortcuts(new Date());
}

function buildShortcuts(now: Date): { key: string; date: string }[] {
  const day = (offset: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    return toDateKey(d);
  };
  const dow = now.getDay();
  return [
    { key: 'TRAINING_ACTION.DATE_TODAY', date: day(0) },
    { key: 'TRAINING_ACTION.DATE_TOMORROW', date: day(1) },
    { key: 'TRAINING_ACTION.DATE_NEXT_MONDAY', date: day(dow === 0 ? 1 : 8 - dow) },
  ];
}
