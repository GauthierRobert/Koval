import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CalendarSource } from '../calendar-vm';

const SOURCE_KEYS: Record<CalendarSource, string> = {
  schedule: 'CALENDAR.MISSING_SCHEDULE',
  sessions: 'CALENDAR.MISSING_SESSIONS',
  clubSessions: 'CALENDAR.MISSING_CLUB_SESSIONS',
  goals: 'CALENDAR.MISSING_GOALS',
};

/** Above a calendar of which one part could not be loaded: names it, and tries again. */
@Component({
  selector: 'app-calendar-missing-notice',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  template: `
    <section class="missing glass" role="status" data-testid="calendar-missing">
      <svg appIcon="alert-circle" width="20" height="20" aria-hidden="true"></svg>
      <div class="missing__text">
        <h2>{{ 'CALENDAR.MISSING_TITLE' | translate }}</h2>
        <ul class="ui-meta">
          @for (key of keys(); track key) {
            <li>{{ key | translate }}</li>
          }
        </ul>
      </div>
      <button
        type="button"
        class="btn-ghost-neutral"
        data-testid="load-error-retry"
        (click)="retry.emit()"
      >
        {{ 'COMMON.RETRY' | translate }}
      </button>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .missing {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-sm) var(--space-md);
      padding: var(--space-md);
      border-radius: var(--radius-lg);
    }
    .missing > svg {
      flex: none;
      color: var(--text-muted);
    }
    .missing__text {
      flex: 1 1 200px;
      min-width: 0;
    }
    .missing h2 {
      margin: 0;
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarMissingNoticeComponent {
  readonly sources = input.required<CalendarSource[]>();
  readonly retry = output<void>();

  readonly keys = computed(() => this.sources().map((source) => SOURCE_KEYS[source]));
}
