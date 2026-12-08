import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  OnInit,
  Output,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  NotificationCenterService,
  PersistedNotification,
} from '../../../services/notification-center.service';
import { CloseOnEscapeDirective } from '../close-on-escape/close-on-escape.directive';

import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-notification-center',
  standalone: true,
  imports: [IconComponent, A11yModule, CommonModule, TranslatePipe, CloseOnEscapeDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="notif-center-overlay" (click)="closed.emit()" (appCloseOnEscape)="closed.emit()">
      <div
        class="notif-center-panel glass"
        role="dialog"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
        aria-modal="true"
        aria-labelledby="notif-center-title"
        (click)="$event.stopPropagation()"
      >
        <div class="notif-center-header">
          <h3 id="notif-center-title">{{ 'NOTIFICATION_CENTER.TITLE' | translate }}</h3>
          <div class="notif-center-actions">
            @if ((center.unreadCount$ | async) ?? 0; as unread) {
              @if (unread > 0) {
                <button class="link-btn" (click)="center.markAllRead()">
                  {{ 'NOTIFICATION_CENTER.MARK_ALL_READ' | translate }}
                </button>
              }
            }
            <button
              class="icon-btn"
              type="button"
              (click)="openPrefs.emit()"
              [attr.aria-label]="'NOTIFICATION_CENTER.PREFERENCES' | translate"
              [title]="'NOTIFICATION_CENTER.PREFERENCES' | translate"
            >
              <svg
                appIcon="settings"
                width="16"
                height="16"
                stroke-width="1.5"
                aria-hidden="true"
              ></svg>
            </button>
            <button
              class="close-btn"
              type="button"
              (click)="closed.emit()"
              [attr.aria-label]="'COMMON.CLOSE' | translate"
            >
              &times;
            </button>
          </div>
        </div>

        @if (center.notifications$ | async; as items) {
          @if (items.length === 0) {
            <div class="notif-empty">{{ 'NOTIFICATION_CENTER.EMPTY' | translate }}</div>
          } @else {
            <ul class="notif-list">
              @for (n of items; track n.id) {
                <li class="notif-item" [class.unread]="!n.read" (click)="onClick(n)">
                  <div
                    class="notif-content"
                    role="button"
                    tabindex="0"
                    (keydown.enter)="onClick(n)"
                    (keydown.space)="$event.preventDefault(); onClick(n)"
                  >
                    <div class="notif-title">{{ n.title }}</div>
                    <div class="notif-body">{{ n.body }}</div>
                    <div class="notif-time">{{ n.createdAt | date: 'short' }}</div>
                  </div>
                  <button
                    class="notif-delete"
                    (click)="onDelete($event, n.id)"
                    [attr.aria-label]="'NOTIFICATION_CENTER.DELETE' | translate"
                  >
                    &times;
                  </button>
                </li>
              }
            </ul>
          }
        }
      </div>
    </div>
  `,
  styles: [
    `
      /* Mobile: the bell lives in the top header, so the panel drops from the top-right. */
      .notif-center-overlay {
        position: fixed;
        inset: 0;
        background: color-mix(in srgb, var(--overlay-backdrop) 55%, transparent);
        display: flex;
        justify-content: flex-end;
        align-items: flex-start;
        padding: calc(var(--mobile-header-height) + var(--space-md)) var(--space-md) var(--space-md);
        z-index: 1000;
      }
      /* Desktop: the bell sits at the foot of the sidebar, so open the panel right beside it. */
      @media (min-width: 769px) {
        .notif-center-overlay {
          justify-content: flex-start;
          align-items: flex-end;
          padding: var(--space-md) var(--space-md) var(--space-md)
            calc(var(--sidebar-width) + var(--space-sm));
        }
        :host(.nc-rail) .notif-center-overlay {
          padding-left: 80px;
        }
      }
      .notif-center-panel {
        width: 380px;
        max-width: 100%;
        max-height: 80vh;
        display: flex;
        flex-direction: column;
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-elevated);
        overflow: hidden;
      }
      .notif-center-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: var(--space-sm) var(--space-sm) var(--space-sm) var(--space-md);
        border-bottom: 1px solid var(--border-color);
      }
      .notif-center-header h3 {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-lg);
        font-weight: var(--weight-semibold);
      }
      .notif-center-actions {
        display: flex;
        align-items: center;
        gap: var(--space-xs);
      }
      .link-btn {
        background: none;
        border: none;
        color: var(--accent-text);
        cursor: pointer;
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        padding: var(--space-xs) var(--space-sm);
        border-radius: var(--radius-sm);
      }
      .icon-btn {
        background: none;
        border: none;
        color: var(--text-muted);
        cursor: pointer;
        padding: var(--space-xs);
        display: inline-flex;
        align-items: center;
        border-radius: var(--radius-sm);
        transition:
          color var(--transition-fast),
          background var(--transition-fast);
      }
      .icon-btn:hover {
        color: var(--text-color);
        background: var(--overlay-8);
      }
      .close-btn {
        background: none;
        border: none;
        color: var(--text-muted);
        font-size: var(--text-2xl);
        cursor: pointer;
        line-height: 1;
        padding: 0 var(--space-xs);
        border-radius: var(--radius-sm);
      }
      .close-btn:hover {
        color: var(--text-color);
        background: var(--overlay-8);
      }
      .notif-empty {
        padding: var(--space-xl) var(--space-md);
        text-align: center;
        color: var(--text-muted);
        font-size: var(--text-base);
      }
      .notif-list {
        list-style: none;
        margin: 0;
        padding: 0;
        overflow-y: auto;
      }
      .notif-item {
        display: flex;
        align-items: flex-start;
        gap: var(--space-sm);
        padding: var(--space-sm) var(--space-md);
        border-bottom: 1px solid var(--overlay-5);
        cursor: pointer;
        transition: background var(--transition-fast);
      }
      .notif-item:hover {
        background: var(--overlay-5);
      }
      .notif-item.unread {
        background: var(--info-subtle);
      }
      .notif-item.unread .notif-title {
        font-weight: var(--weight-semibold);
      }
      .notif-content {
        flex: 1;
        min-width: 0;
      }
      .notif-title {
        font-size: var(--text-base);
        color: var(--text-color);
      }
      .notif-body {
        font-size: var(--text-sm);
        color: var(--text-muted);
        margin-top: 2px;
      }
      .notif-time {
        font-size: var(--text-xs);
        color: var(--text-dim);
        margin-top: var(--space-xs);
        font-variant-numeric: tabular-nums;
      }
      .notif-delete {
        background: none;
        border: none;
        color: var(--text-dim);
        font-size: var(--text-xl);
        cursor: pointer;
        padding: 0 var(--space-xs);
        border-radius: var(--radius-sm);
        line-height: 1;
      }
      .notif-delete:hover {
        color: var(--danger-color);
        background: var(--danger-subtle);
      }
    `,
  ],
})
export class NotificationCenterComponent implements OnInit {
  protected center = inject(NotificationCenterService);
  private router = inject(Router);

  @Output() closed = new EventEmitter<void>();
  @Output() openPrefs = new EventEmitter<void>();

  ngOnInit(): void {
    this.center.loadPage(0, 50);
    this.center.refreshUnreadCount();
  }

  onClick(n: PersistedNotification): void {
    if (!n.read) {
      this.center.markRead(n.id);
    }
    this.navigateForNotification(n);
  }

  onDelete(event: Event, id: string): void {
    event.stopPropagation();
    this.center.delete(id);
  }

  private navigateForNotification(n: PersistedNotification): void {
    const data = n.data ?? {};
    const type = n.type ?? data['type'];
    if ((type === 'sessionImported' || type === 'SESSION_IMPORTED') && data['sessionId']) {
      this.router.navigate(['/history', data['sessionId']]);
    } else if ((type === 'workoutAssigned' || type === 'TRAINING_ASSIGNED') && data['trainingId']) {
      this.router.navigate(['/dashboard']);
    } else if (type === 'WORKOUT_FEEDBACK') {
      this.router.navigate(
        ['/coach'],
        data['athleteId'] ? { queryParams: { athleteId: data['athleteId'] } } : {},
      );
    } else if ((type === 'clubSessionCreated' || type === 'SESSION_CREATED') && data['clubId']) {
      this.router.navigate(['/clubs', data['clubId']]);
    } else if (data['clubId']) {
      this.router.navigate(['/clubs', data['clubId']]);
    }
    this.closed.emit();
  }
}
