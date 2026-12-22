import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * The line above the races: how many match, over which period, and how to clear the filters. The
 * page projects its List / Map switch here on phones, so both share one row.
 */
@Component({
  selector: 'app-race-count',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="count" aria-live="polite">
      @if (count(); as n) {
        <strong>{{
          (n === 1 ? 'RACES.RESULTS_COUNT_ONE' : 'RACES.RESULTS_COUNT') | translate: { count: n }
        }}</strong>
        <span>{{ period() }}</span>
      }
    </p>
    @if (canReset() && count()) {
      <button type="button" class="btn-ghost-neutral small" (click)="resetFilters.emit()">
        {{ 'RACES.RESET_FILTERS' | translate }}
      </button>
    }
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-md);
      min-height: 32px;
    }
    .count {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-sm);
      margin: 0;
      font-size: var(--text-base);
      color: var(--text-muted);
    }
    .count strong {
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    @media (max-width: 768px) {
      .count {
        flex: 1 1 0;
        flex-direction: column;
        font-size: var(--text-sm);
      }
      .count strong {
        font-size: var(--text-base);
      }
      /* Clearing the filters goes under the count and the view switch, not between them. */
      button {
        order: 1;
        flex: 1 1 100%;
      }
    }
  `,
})
export class RaceCountComponent {
  /** Null while loading. */
  readonly count = input<number | null>(null);
  readonly period = input('');
  readonly canReset = input(false);
  readonly resetFilters = output<void>();
}
