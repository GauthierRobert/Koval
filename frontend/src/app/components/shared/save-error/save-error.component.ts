import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';

/**
 * "Saving failed, and why", inside the dialog or form that stays open. Put it last in the body.
 *
 *   readonly saveError = signal<unknown>(null);   // null again when the user retries
 *   …subscribe({ error: (e) => this.saveError.set(e) })
 *
 *   <app-save-error [error]="saveError()" />
 *
 * `message` replaces the text when the dialog knows better than the server ("No group uses this
 * code"). The toast the error interceptor raised for the same failure is taken away: said once.
 * It scrolls itself into view: in a dialog longer than the screen it would else go unseen.
 */
@Component({
  selector: 'app-save-error',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (text(); as text) {
      <p class="modal-notice modal-notice--danger" role="alert">{{ text }}</p>
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }
  `,
})
export class SaveErrorComponent {
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);

  readonly error = input<unknown>(null);
  readonly message = input<string | null>(null);

  private readonly reason = computed(() =>
    this.error() ? failureMessage(this.error(), this.translate) : null,
  );
  protected readonly text = computed(() => this.message() ?? this.reason());

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect(() => {
      // `error` too: the same failure again, after the user scrolled back up, is shown again.
      this.error();
      if (this.text()) host.scrollIntoView?.({ block: 'nearest' });
    });
    effect(() => {
      const reason = this.reason();
      if (reason) this.toasts.dismissMessage(reason);
    });
  }
}
