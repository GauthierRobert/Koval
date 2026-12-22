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
import { combineLatest } from 'rxjs';
import {
  NotificationCenterService,
  PersistedNotification,
} from '../../../services/notification-center.service';
import { formatDayTime, formatTimeOfDay, isToday } from '../../../utils/date.utils';
import { notificationTarget } from '../../../utils/notification-target';
import { CloseOnEscapeDirective } from '../close-on-escape/close-on-escape.directive';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { NotificationTextPipe } from '../format/server-text.pipes';
import { IconComponent } from '../icon/icon.component';
import { KeepFocusDirective } from '../keep-focus/keep-focus.directive';
import { LoadErrorComponent } from '../load-error/load-error.component';

@Component({
  selector: 'app-notification-center',
  standalone: true,
  imports: [
    IconComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    A11yModule,
    CommonModule,
    TranslatePipe,
    NotificationTextPipe,
    CloseOnEscapeDirective,
    KeepFocusDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-center.component.html',
  styleUrl: './notification-center.component.css',
})
export class NotificationCenterComponent implements OnInit {
  protected center = inject(NotificationCenterService);
  private router = inject(Router);

  @Output() closed = new EventEmitter<void>();
  @Output() openPrefs = new EventEmitter<void>();

  readonly vm$ = combineLatest({
    state: this.center.loadState$,
    items: this.center.notifications$,
    unread: this.center.unreadCount$,
  });

  ngOnInit(): void {
    this.load();
    this.center.refreshUnreadCount();
  }

  load(): void {
    this.center.loadPage(0, 50);
  }

  /** Today: the time is enough; before that, the day matters more. */
  when(createdAt: string): string {
    return isToday(new Date(createdAt)) ? formatTimeOfDay(createdAt) : formatDayTime(createdAt);
  }

  onClick(n: PersistedNotification): void {
    if (!n.read) {
      this.center.markRead(n.id);
    }
    const target = notificationTarget(n.type, n.data);
    if (!target) return;
    this.router.navigate(target.commands, { queryParams: target.queryParams });
    this.closed.emit();
  }

  onDelete(id: string): void {
    this.center.delete(id);
  }
}
