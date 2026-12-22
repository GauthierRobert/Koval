import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * One sentence saying which part of a chart or card could not be loaded, with "Try again" beside
 * it: for the parts that sit among data that did load. A whole card or page uses `app-load-error`.
 */
@Component({
  selector: 'app-load-error-line',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p role="status">
      {{ text() }}
      <button
        type="button"
        class="ui-panel__link"
        data-testid="load-error-retry"
        (click)="retry.emit()"
      >
        {{ 'COMMON.RETRY' | translate }}
      </button>
    </p>
  `,
  styles: `
    p {
      margin: 0;
      font-size: var(--text-base);
      line-height: var(--leading-normal);
      color: var(--text-muted);
    }
    button {
      min-height: 32px;
      padding: 0;
      font-size: inherit;
      text-decoration: underline;
      text-underline-offset: 3px;
      color: var(--text-color);
    }
  `,
})
export class LoadErrorLineComponent {
  readonly text = input.required<string>();
  readonly retry = output<void>();
}
