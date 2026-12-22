import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { rescueFocus } from '../../../utils/return-focus.util';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { IconComponent } from '../icon/icon.component';

/**
 * What a page, section or dialog shows when its data could not be loaded: says so, and offers to
 * try again. Never show an empty state ("nothing yet") for a failed request.
 *
 *   <app-load-error [title]="'GOALS.LOAD_FAILED' | translate" (retry)="retry$.next()" />
 *
 * `line` says it in one line: for a small part of a page, or beside another failure.
 * `title` names what is missing ("Your goals could not be loaded"). `bare` and `level` as in
 * `<app-empty-state>`. The toast that says the server cannot be reached is taken away: said once.
 */
@Component({
  selector: 'app-load-error',
  standalone: true,
  imports: [EmptyStateComponent, IconComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (line()) {
      <p class="load-line" role="status">
        <svg appIcon="alert-circle" width="16" height="16" aria-hidden="true"></svg>
        <span>{{ title() ?? ('COMMON.LOAD_FAILED' | translate) }}</span>
        <button
          type="button"
          class="ui-panel__link"
          data-testid="load-error-retry"
          (click)="again()"
        >
          {{ 'COMMON.RETRY' | translate }}
        </button>
      </p>
    } @else {
      <app-empty-state
        glyph="alert-circle"
        [bare]="bare()"
        [level]="level()"
        [title]="title() ?? ('COMMON.LOAD_FAILED' | translate)"
        [caption]="caption() ?? ('COMMON.LOAD_FAILED_HINT' | translate)"
      >
        <button
          type="button"
          class="btn-ghost-neutral"
          data-testid="load-error-retry"
          (click)="again()"
        >
          {{ 'COMMON.RETRY' | translate }}
        </button>
      </app-empty-state>
    }
  `,
  styles: `
    .load-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-sm);
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-base);
    }
    .load-line svg {
      flex: none;
    }
  `,
})
export class LoadErrorComponent {
  readonly title = input<string | undefined>(undefined);
  readonly caption = input<string | undefined>(undefined);
  readonly bare = input(false, { transform: booleanAttribute });
  readonly line = input(false, { transform: booleanAttribute });
  readonly level = input<2 | 3>(3);
  readonly retry = output<void>();
  private readonly document = inject(DOCUMENT);

  constructor() {
    const toasts = inject(ErrorToastService);
    const translate = inject(TranslateService);
    for (const status of [0, 500, 502, 503]) {
      toasts.dismissMessage(failureMessage({ status }, translate));
    }
  }

  again(): void {
    this.retry.emit();
    rescueFocus(this.document); // the button goes away while it loads
  }
}
