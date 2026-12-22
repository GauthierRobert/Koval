import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { formatTimeOfDay } from '../../../../../../../utils/date.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';
import { DAYS_OF_WEEK } from '../session-form-mapper';
import { formatDuration, sessionSportIcon } from './session-form-format';

/**
 * Live recap shown under a session dialog's title: what the members will see
 * ("Saturday ride · Sat 12 Dec, 09:00 · 2 h · Bois de la Cambre") while the form is filled in.
 * Takes plain values so it re-renders on every keystroke of the parent form.
 */
@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [TranslatePipe, SportIconComponent],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sf-summary" data-testid="session-form-summary">
      <span class="sf-summary__badge" aria-hidden="true">
        <app-sport-icon [sport]="icon()" [size]="20" />
      </span>
      <span class="sf-summary__text">
        <span class="sf-summary__title" [class.is-placeholder]="!title()">
          {{ title() || ('CLUB_SESSIONS.SUMMARY_UNTITLED' | translate) }}
        </span>
        <span class="sf-summary__meta">
          @if (when(); as w) {
            {{
              (mode() === 'weekly' ? 'CLUB_SESSIONS.SUMMARY_WEEKLY' : 'CLUB_SESSIONS.SUMMARY_ONCE')
                | translate: w
            }}
          } @else {
            <span class="is-placeholder">{{ 'CLUB_SESSIONS.SUMMARY_NO_WHEN' | translate }}</span>
          }
          @for (part of extras(); track $index) {
            <span aria-hidden="true"> · </span>{{ part }}
          }
        </span>
      </span>
      @if (mode() === 'weekly') {
        <span class="ui-tag ui-tag--accent">{{
          'CLUB_SESSIONS.BTN_CREATE_RECURRING' | translate
        }}</span>
      }
    </div>
  `,
})
export class SessionSummaryComponent {
  readonly mode = input<'once' | 'weekly'>('once');
  readonly title = input<string | null | undefined>('');
  readonly sport = input<string | null | undefined>('');
  /** `YYYY-MM-DDTHH:mm` of a one-off session. */
  readonly scheduledAt = input<string | null | undefined>('');
  readonly dayOfWeek = input<string | null | undefined>('');
  readonly timeOfDay = input<string | null | undefined>('');
  readonly durationMinutes = input<number | string | null | undefined>(null);
  readonly location = input<string | null | undefined>('');

  readonly icon = computed(() => sessionSportIcon(this.sport()));

  /** Translation params of the "when" line, or null while the day or the time is missing. */
  readonly when = computed((): { day: string; time: string } | null => {
    const locale = uiLocale();
    if (this.mode() === 'weekly') {
      const index = DAYS_OF_WEEK.indexOf(this.dayOfWeek() as (typeof DAYS_OF_WEEK)[number]);
      const time = this.timeOfDay();
      if (index < 0 || !time) return null;
      // 1 January 2024 is a Monday.
      const day = new Date(2024, 0, 1 + index).toLocaleDateString(locale, { weekday: 'long' });
      return { day, time: clock(time) };
    }
    const [date, time] = String(this.scheduledAt() ?? '').split('T');
    if (!date || !time) return null;
    const [y, m, d] = date.split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    return { day, time: clock(time) };
  });

  readonly extras = computed(() =>
    [formatDuration(this.durationMinutes()), (this.location() ?? '').trim()].filter(Boolean),
  );
}

/** `HH:mm` as the reader writes it ("6:00 PM" / "18:00"). */
function clock(time: string): string {
  return formatTimeOfDay(`2024-01-01T${time.slice(0, 5)}:00`);
}
