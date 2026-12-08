import { TranslatePipe } from '@ngx-translate/core';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ErrorToastService } from '../../../services/error-toast.service';

@Component({
  selector: 'app-error-toast',
  standalone: true,
  imports: [TranslatePipe, AsyncPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="error-toast-container" aria-live="assertive" role="alert">
      @for (toast of toasts$ | async; track toast.id) {
        <div
          class="error-toast"
          [class.error]="toast.severity === 'error'"
          [class.warning]="toast.severity === 'warning'"
          [class.info]="toast.severity === 'info'"
          [class.success]="toast.severity === 'success'"
        >
          <span class="error-toast-message">{{ toast.message }}</span>
          @if (toast.action) {
            <button class="error-toast-action" type="button" (click)="runAction(toast.id)">
              {{ toast.action.label }}
            </button>
          }
          <button
            class="error-toast-close"
            (click)="dismiss(toast.id)"
            [attr.aria-label]="'NOTIFICATIONS.CLOSE_ARIA' | translate"
          >
            &times;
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
        background: none;
        border: none;
        color: var(--text-muted);
        font-size: var(--text-xl);
        cursor: pointer;
        min-width: 32px;
        min-height: 32px;
        margin: calc(-1 * var(--space-xs)) calc(-1 * var(--space-sm)) calc(-1 * var(--space-xs)) 0;
        border-radius: var(--radius-sm);
        line-height: 1;
        flex-shrink: 0;
      }

      /* Phones: full width, above the bottom tab bar instead of on top of it. */
      @media (max-width: 768px) {
        .error-toast-container {
          left: var(--space-sm);
          right: var(--space-sm);
          bottom: calc(
            var(--mobile-tabbar-height) + env(safe-area-inset-bottom, 0px) + var(--space-sm)
          );
          max-width: none;
        }

        .error-toast {
          min-width: 0;
        }
      }

      .error-toast-close:hover {
        color: var(--text-color);
        background: var(--overlay-8);
      }

      .error-toast-action {
        background: transparent;
        border: 1px solid var(--border-color);
        border-radius: var(--radius-pill);
        color: var(--text-color);
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        cursor: pointer;
        padding: var(--space-xs) var(--space-sm);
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

  dismiss(id: number): void {
    this.errorToastService.dismiss(id);
  }

  runAction(id: number): void {
    this.errorToastService.runAction(id);
  }
}
