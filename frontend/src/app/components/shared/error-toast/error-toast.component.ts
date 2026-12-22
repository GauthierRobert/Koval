import { TranslatePipe } from '@ngx-translate/core';
import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { AsyncPipe, DOCUMENT } from '@angular/common';
import { ErrorToastService } from '../../../services/error-toast.service';
import { returnFocus } from '../../../utils/return-focus.util';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-error-toast',
  standalone: true,
  imports: [TranslatePipe, AsyncPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="error-toast-container"
      (focusin)="onFocusIn($event)"
      (focusout)="setFocused($event)"
      (pointerenter)="setPointed($event, true)"
      (pointerleave)="setPointed($event, false)"
    >
      @for (toast of toasts$ | async; track toast.id) {
        <!-- Errors interrupt screen readers, the rest waits its turn. -->
        <div
          class="error-toast"
          [attr.role]="toast.severity === 'error' ? 'alert' : 'status'"
          [class.error]="toast.severity === 'error'"
          [class.warning]="toast.severity === 'warning'"
          [class.info]="toast.severity === 'info'"
          [class.success]="toast.severity === 'success'"
        >
          <span class="error-toast-message">{{ toast.message }}</span>
          @if (toast.action) {
            <button
              class="error-toast-action"
              type="button"
              [attr.aria-keyshortcuts]="toast.action.undo ? 'Control+Z Meta+Z' : null"
              [title]="toast.action.undo ? undoKeys : ''"
              (click)="runAction(toast.id)"
            >
              {{ toast.action.label }}
            </button>
          }
          <button
            type="button"
            class="btn-icon btn-icon--sm error-toast-close"
            (click)="dismiss(toast.id)"
            [attr.aria-label]="'NOTIFICATIONS.CLOSE_ARIA' | translate"
          >
            <svg appIcon="close" width="16" height="16" aria-hidden="true"></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .error-toast-container {
        position: fixed;
        bottom: var(--space-lg);
        right: var(--space-lg);
        z-index: 10000;
        display: flex;
        flex-direction: column;
        gap: var(--space-sm);
        max-width: 420px;
      }

      /* Severity is a leading dot (not a coloured edge) plus the message itself. */
      .error-toast {
        --toast-color: var(--danger-color);
        background: var(--surface-color);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-lg);
        padding: var(--space-sm) var(--space-md);
        display: flex;
        align-items: center;
        gap: var(--space-sm);
        box-shadow: var(--shadow-elevated);
        animation: slideUp 0.3s ease-out;
        min-width: 300px;
      }

      .error-toast::before {
        content: '';
        flex: none;
        width: 8px;
        height: 8px;
        border-radius: var(--radius-circle);
        background: var(--toast-color);
      }

      .error-toast.warning {
        --toast-color: var(--dev-accent-color);
      }

      .error-toast.info {
        --toast-color: var(--info-color);
      }

      .error-toast.success {
        --toast-color: var(--success-color);
      }

      .error-toast-message {
        flex: 1;
        color: var(--text-color);
        font-size: var(--text-base);
        line-height: var(--leading-normal);
      }

      .error-toast-close {
        margin-right: calc(-1 * var(--space-sm));
      }

      /* Phones: full width, above the bottom tab bar instead of on top of it. */
      @media (max-width: 768px) {
        .error-toast-container {
          left: var(--space-sm);
          right: var(--space-sm);
          pointer-events: none;
          bottom: calc(
            var(--mobile-tabbar-height) + env(safe-area-inset-bottom, 0px) + var(--space-sm)
          );
          max-width: none;
        }

        .error-toast {
          min-width: 0;
          pointer-events: auto;
        }

        .error-toast-action {
          min-height: 40px;
        }
      }

      /* While a dialog is open: away from its actions, which sit at its bottom right. */
      :host-context(html.modal-open) .error-toast-container {
        left: var(--space-lg);
        right: auto;
      }

      @media (max-width: 768px) {
        :host-context(html.modal-open) .error-toast-container {
          top: calc(env(safe-area-inset-top, 0px) + var(--space-sm));
          right: var(--space-sm);
          bottom: auto;
          left: var(--space-sm);
        }

        /* A full-screen dialog has its title and close button there. */
        :host-context(html.modal-open:has(.modal-shell-backdrop.is-fullscreen))
          .error-toast-container {
          top: calc(env(safe-area-inset-top, 0px) + 72px);
        }
      }

      .error-toast-action {
        background: transparent;
        border: 1px solid var(--border-color);
        border-radius: var(--radius-pill);
        color: var(--text-color);
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        cursor: pointer;
        min-height: 32px;
        padding: var(--space-xs) 12px;
        flex-shrink: 0;
      }

      .error-toast-action:hover {
        background: var(--accent-subtle);
        color: var(--accent-text);
        border-color: var(--accent-border);
      }

      @keyframes slideUp {
        from {
          transform: translateY(100%);
          opacity: 0;
        }
        to {
          transform: translateY(0);
          opacity: 1;
        }
      }
    `,
  ],
})
export class ErrorToastComponent {
  private readonly errorToastService = inject(ErrorToastService);
  readonly toasts$ = this.errorToastService.toasts$;

  readonly undoKeys = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z';

  private readonly document = inject(DOCUMENT);
  /** What had the focus before a button in here. */
  private before: HTMLElement | null = null;
  private focused = false;
  private pointed = false;

  onFocusIn(event: FocusEvent): void {
    const from = event.relatedTarget as HTMLElement | null;
    if (!from?.closest('app-error-toast')) this.before = from;
    this.focused = true;
    this.updateHold();
  }

  setFocused(event: FocusEvent): void {
    this.focused = !!(event.relatedTarget as HTMLElement | null)?.closest('app-error-toast');
    this.updateHold();
  }

  /** A finger does not hover: after a tap nothing would tell that it left. */
  setPointed(event: PointerEvent, pointed: boolean): void {
    this.pointed = pointed && event.pointerType === 'mouse';
    this.updateHold();
  }

  /** The toasts stay while the mouse or the focus is on them (WCAG 2.2.1). */
  private updateHold(): void {
    this.errorToastService.hold(this.focused || this.pointed);
  }

  /** The toast leaves the screen before anybody has time to reach it with Tab. */
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z')
      return;
    // Pages with an undo of their own (the builder) come first, and so does the text of a field.
    const typing = (event.target as Element | null)?.closest?.(
      'input, textarea, select, [contenteditable="true"]',
    );
    if (!event.defaultPrevented && !typing && this.errorToastService.undoLast())
      event.preventDefault();
  }

  dismiss(id: number): void {
    returnFocus(this.before, this.document);
    this.errorToastService.dismiss(id);
  }

  runAction(id: number): void {
    // First: a dialog opened by the action gives the focus back to what has it now.
    returnFocus(this.before, this.document);
    this.errorToastService.runAction(id);
  }
}
