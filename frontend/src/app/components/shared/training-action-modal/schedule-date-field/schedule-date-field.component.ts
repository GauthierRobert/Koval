import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { toDateKey } from '../../../../utils/date.utils';

/** Date input with one-tap shortcuts (today, tomorrow, next Monday). */
@Component({
  selector: 'app-schedule-date-field',
  standalone: true,
  imports: [TranslatePipe],
  template: `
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
        (input)="dateChange.emit($any($event.target).value)"
      />
    </div>
  `,
  styles: `
    :host {
      display: contents;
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
  @Output() dateChange = new EventEmitter<string>();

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
