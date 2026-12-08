import { TranslatePipe } from '@ngx-translate/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  NgZone,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { NotificationService } from '../../../services/notification.service';
import { ClubSessionService } from '../../../services/club-session.service';
import type { MessagePayload } from 'firebase/messaging';

@Component({
  selector: 'app-notification-toast',
  standalone: true,
  imports: [TranslatePipe, CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible$ | async) {
      <div
        class="toast-container"
        (click)="onToastClick()"
        (keydown.enter)="onToastKey($event)"
        tabindex="0"
        role="status"
        aria-live="polite"
      >
        <div class="toast" [class.toast-cancelled]="data['type'] === 'SESSION_CANCELLED'">
          <div class="toast-content">
            <strong>{{ title }}</strong>
            <span>{{ body }}</span>
            @if (data['type'] === 'WAITING_LIST_PROMOTED') {
              <div class="toast-actions">
                <button class="toast-refuse-btn" (click)="onRefuse($event)">
                  {{ 'NOTIFICATIONS.BTN_REFUSE_SPOT' | translate }}
                </button>
              </div>
            }
          </div>
          <button
            class="toast-close"
            (click)="dismiss($event)"
            [attr.aria-label]="'NOTIFICATIONS.DISMISS_ARIA' | translate"
          >
            &times;
          </button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .toast-container {
        position: fixed;
        top: var(--space-md);
        right: var(--space-md);
        z-index: 10000;
        cursor: pointer;
      }
      /* Floating above the page: a solid surface, status shown by the title colour. */
      .toast {
        background: var(--surface-color);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-lg);
        padding: var(--space-md);
        display: flex;
        align-items: flex-start;
        gap: var(--space-sm);
        min-width: 300px;
        max-width: 420px;
        box-shadow: var(--shadow-elevated);
        animation: slideIn 0.3s ease-out;
      }
      @media (max-width: 768px) {
        .toast-container {
          top: calc(env(safe-area-inset-top, 0px) + var(--space-sm));
          left: var(--space-sm);
          right: var(--space-sm);
        }
        .toast {
          min-width: 0;
          max-width: none;
        }
      }
      .toast-content {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
        flex: 1;
      }
      .toast-content strong {
        color: var(--text-color);
        font-size: var(--text-lg);
        font-weight: var(--weight-semibold);
      }
      .toast-content span {
        color: var(--text-muted);
        font-size: var(--text-base);
      }
      .toast-close {
        background: none;
        border: none;
        color: var(--text-muted);
        font-size: var(--text-xl);
        cursor: pointer;
        padding: 0 var(--space-xs);
        border-radius: var(--radius-sm);
        line-height: 1;
      }
      .toast-close:hover {
        color: var(--text-color);
        background: var(--overlay-8);
      }
      .toast-actions {
        margin-top: var(--space-sm);
      }
      .toast-refuse-btn {
        background: var(--danger-subtle);
        color: var(--danger-color);
        border: 1px solid var(--danger-border);
        border-radius: var(--radius-pill);
        padding: var(--space-xs) var(--space-md);
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        cursor: pointer;
        transition: background var(--transition-fast);
      }
      .toast-refuse-btn:hover {
        background: var(--danger-hover);
      }
      .toast-cancelled .toast-content strong {
        color: var(--danger-color);
      }
      @keyframes slideIn {
        from {
          transform: translateX(100%);
          opacity: 0;
        }
        to {
          transform: translateX(0);
          opacity: 1;
        }
      }
    `,
  ],
})
export class NotificationToastComponent implements OnInit, OnDestroy {
  private readonly notificationService = inject(NotificationService);
  private readonly clubSessionService = inject(ClubSessionService);
  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private dismissTimer: ReturnType<typeof setTimeout> | null = null;

  visible$ = new BehaviorSubject<boolean>(false);
  title = '';
  body = '';
  data: Record<string, string> = {};

  ngOnInit(): void {
    this.notificationService.foregroundNotification$
      .pipe(
        filter((p): p is MessagePayload => p !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((payload) => {
        // Backend sends data-only FCM messages — title/body live in payload.data.
        const data = (payload.data as Record<string, string>) || {};
        this.title = data['title'] || payload.notification?.title || 'Notification';
        this.body = data['body'] || payload.notification?.body || '';
        this.data = data;
        this.ngZone.run(() => this.visible$.next(true));

        if (this.dismissTimer) clearTimeout(this.dismissTimer);
        const timeout = this.data['type'] === 'WAITING_LIST_PROMOTED' ? 15000 : 5000;
        this.dismissTimer = setTimeout(
          () => this.ngZone.run(() => this.visible$.next(false)),
          timeout,
        );
      });
  }

  onToastClick(): void {
    this.visible$.next(false);
    const type = this.data['type'];
    if (type === 'SESSION_IMPORTED' && this.data['sessionId']) {
      this.router.navigate(['/history', this.data['sessionId']]);
    } else if (type === 'TRAINING_ASSIGNED') {
      this.router.navigate(['/calendar']);
    } else if (type === 'WORKOUT_FEEDBACK') {
      const athleteId = this.data['athleteId'];
      this.router.navigate(['/coach'], athleteId ? { queryParams: { athleteId } } : {});
    } else if (
      type === 'SESSION_CREATED' ||
      type === 'WAITING_LIST_PROMOTED' ||
      type === 'SESSION_CANCELLED' ||
      type === 'CHAT_MESSAGE'
    ) {
      const clubId = this.data['clubId'];
      if (clubId) {
        this.router.navigate(['/clubs', clubId]);
      }
    }
  }

  /** Enter on the toast itself opens it; Enter on an inner button is left to that button. */
  onToastKey(event: Event): void {
    if (event.target === event.currentTarget) this.onToastClick();
  }

  onRefuse(event: Event): void {
    event.stopPropagation();
    const clubId = this.data['clubId'];
    const sessionId = this.data['sessionId'];
    if (clubId && sessionId) {
      this.clubSessionService.cancelSession(clubId, sessionId).subscribe({ error: () => {} });
    }
    this.visible$.next(false);
  }

  dismiss(event: Event): void {
    event.stopPropagation();
    this.visible$.next(false);
  }

  ngOnDestroy(): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);
  }
}
