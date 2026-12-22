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
import { CloseOnEscapeDirective } from '../close-on-escape/close-on-escape.directive';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-notification-center',
  standalone: true,
  imports: [
    IconComponent,
    EmptyStateComponent,
    A11yModule,
    CommonModule,
    TranslatePipe,
    CloseOnEscapeDirective,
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
  timeFormat(createdAt: string): string {
    const sameDay = new Date(createdAt).toDateString() === new Date().toDateString();
    return sameDay ? 'shortTime' : 'MMM d, HH:mm';
  }

  onClick(n: PersistedNotification): void {
    if (!n.read) {
      this.center.markRead(n.id);
    }
    this.navigateForNotification(n);
  }

  onDelete(id: string): void {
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
