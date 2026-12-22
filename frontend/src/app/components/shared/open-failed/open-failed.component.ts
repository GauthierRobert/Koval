import { ChangeDetectionStrategy, Component, inject, OnInit, output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';

/**
 * For the `@error` block of a deferred dialog: its code could not be downloaded (offline, or a new
 * version of Koval was put online since the page was opened). Says so with a Reload button, and
 * tells the parent that the dialog is closed, so nothing stays half open.
 *
 *   @defer (on immediate) { <app-x-modal (closed)="open.set(false)" /> }
 *   @error { <app-open-failed (closed)="open.set(false)" /> }
 */
@Component({
  selector: 'app-open-failed',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenFailedComponent implements OnInit {
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  readonly closed = output<void>();

  ngOnInit(): void {
    const message = this.translate.instant('COMMON.OPEN_FAILED') as string;
    this.toasts.dismissMessage(message); // a second try: one toast, not a pile
    this.toasts.showWithAction(
      message,
      {
        label: this.translate.instant('COMMON.RELOAD') as string,
        onClick: () => window.location.reload(),
      },
      'error',
      12_000,
    );
    // After the change detection that created this component.
    queueMicrotask(() => this.closed.emit());
  }
}
