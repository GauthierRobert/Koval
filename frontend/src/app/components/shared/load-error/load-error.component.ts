import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { EmptyStateComponent } from '../empty-state/empty-state.component';

/**
 * What a page, section or dialog shows when its data could not be loaded: says so, and offers to
 * try again. Never show an empty state ("nothing yet") for a failed request.
 *
 *   <app-load-error [title]="'GOALS.LOAD_FAILED' | translate" (retry)="retry$.next()" />
 *
 * `title` names what is missing ("Your goals could not be loaded"). `bare` and `level` as in
 * `<app-empty-state>`. The toast that says the server cannot be reached is taken away: said once.
 */
@Component({
  selector: 'app-load-error',
  standalone: true,
  imports: [EmptyStateComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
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
        (click)="retry.emit()"
      >
        {{ 'COMMON.RETRY' | translate }}
      </button>
    </app-empty-state>
  `,
})
export class LoadErrorComponent {
  readonly title = input<string | undefined>(undefined);
  readonly caption = input<string | undefined>(undefined);
  readonly bare = input(false, { transform: booleanAttribute });
  readonly level = input<2 | 3>(3);
  readonly retry = output<void>();

  constructor() {
    const toasts = inject(ErrorToastService);
    const translate = inject(TranslateService);
    for (const status of [0, 500, 502, 503]) {
      toasts.dismissMessage(failureMessage({ status }, translate));
    }
  }
}
