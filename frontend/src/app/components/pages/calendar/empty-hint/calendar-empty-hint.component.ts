import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/** Shown above an empty week or month that is not over yet: how to put training in it. */
@Component({
  selector: 'app-calendar-empty-hint',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent],
  template: `
    <section class="hint glass" data-testid="calendar-empty-hint" aria-labelledby="cal-hint-title">
      <svg appIcon="calendar" width="24" height="24" stroke-width="1.5" aria-hidden="true"></svg>
      <div class="hint__text">
        <h2 class="hint__title" id="cal-hint-title">
          {{ 'CALENDAR_WEEK.EMPTY_HINT_TITLE' | translate }}
        </h2>
        <p class="hint__body">{{ 'CALENDAR_WEEK.EMPTY_HINT_BODY' | translate }}</p>
      </div>
      <div class="hint__actions">
        <a class="btn-ghost-neutral" routerLink="/plans">
          {{ 'CALENDAR_WEEK.EMPTY_HINT_PLANS' | translate }}
        </a>
        <a class="btn-primary" routerLink="/trainings">
          {{ 'CALENDAR_WEEK.EMPTY_HINT_WORKOUTS' | translate }}
        </a>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .hint {
      display: flex;
      align-items: center;
      gap: var(--space-md);
      flex-wrap: wrap;
      padding: var(--space-md) var(--space-lg);
    }
    .hint > svg {
      flex-shrink: 0;
      color: var(--accent-color);
    }
    .hint__text {
      flex: 1 1 240px;
      min-width: 0;
    }
    .hint__title {
      margin: 0;
      font-size: var(--text-sm);
      font-weight: 700;
      color: var(--text-color);
    }
    .hint__body {
      margin: 2px 0 0;
      font-size: var(--text-sm);
      color: var(--text-muted);
      line-height: 1.4;
    }
    .hint__actions {
      display: flex;
      gap: var(--space-sm);
      flex-wrap: wrap;
    }
    .hint__actions a {
      text-decoration: none;
    }
    @media (max-width: 768px) {
      .hint {
        padding: var(--space-md);
      }
      .hint > svg {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarEmptyHintComponent {}
