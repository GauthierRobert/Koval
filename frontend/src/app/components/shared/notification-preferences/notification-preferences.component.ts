import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  isDevMode,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../services/auth.service';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

export interface NotificationPreferences {
  workoutAssigned: boolean;
  workoutReminder: boolean;
  workoutCompletedCoach: boolean;
  clubSessionCreated: boolean;
  clubSessionCancelled: boolean;
  waitingListPromoted: boolean;
  planActivated: boolean;
  sessionImported: boolean;
}

type PreferenceKey = keyof NotificationPreferences;

interface PreferenceGroup {
  titleKey: string;
  coachOnly?: boolean;
  items: readonly { key: PreferenceKey; labelKey: string }[];
}

const GROUPS: readonly PreferenceGroup[] = [
  {
    titleKey: 'NOTIFICATIONS.GROUP_TRAINING',
    items: [
      { key: 'workoutReminder', labelKey: 'NOTIFICATIONS.WORKOUT_REMINDER' },
      { key: 'workoutAssigned', labelKey: 'NOTIFICATIONS.WORKOUT_ASSIGNED' },
      { key: 'planActivated', labelKey: 'NOTIFICATIONS.PLAN_ACTIVATED' },
      { key: 'sessionImported', labelKey: 'NOTIFICATIONS.SESSION_IMPORTED' },
    ],
  },
  {
    titleKey: 'NOTIFICATIONS.GROUP_CLUBS',
    items: [
      { key: 'clubSessionCreated', labelKey: 'NOTIFICATIONS.CLUB_SESSION_CREATED' },
      { key: 'clubSessionCancelled', labelKey: 'NOTIFICATIONS.CLUB_SESSION_CANCELLED' },
      { key: 'waitingListPromoted', labelKey: 'NOTIFICATIONS.WAITING_LIST_PROMOTED' },
    ],
  },
  {
    titleKey: 'NOTIFICATIONS.GROUP_COACHING',
    coachOnly: true,
    items: [{ key: 'workoutCompletedCoach', labelKey: 'NOTIFICATIONS.WORKOUT_COMPLETED_COACH' }],
  },
];

/** Which events notify the user. Each switch is saved at once, and goes back if the save fails. */
@Component({
  selector: 'app-notification-preferences',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-shell
      [title]="'NOTIFICATIONS.TITLE' | translate"
      [subtitle]="'NOTIFICATIONS.SUBTITLE' | translate"
      size="md"
      (closed)="closed.emit()"
    >
      @if (prefs(); as current) {
        @for (group of groups(); track group.titleKey) {
          <section class="modal-section">
            <h3 class="modal-section-title">{{ group.titleKey | translate }}</h3>
            <div class="ui-list">
              @for (item of group.items; track item.key) {
                <label class="ui-row">
                  <span class="ui-row__body pref-label">{{ item.labelKey | translate }}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    class="ui-switch"
                    [checked]="current[item.key]"
                    (change)="toggle(item.key, $any($event.target).checked)"
                  />
                </label>
              }
            </div>
          </section>
        }
      } @else if (failed()) {
        <app-empty-state
          glyph="alert-circle"
          [bare]="true"
          [title]="'NOTIFICATIONS.LOAD_FAILED' | translate"
        >
          <button type="button" class="btn-ghost-neutral" (click)="load()">
            {{ 'COMMON.RETRY' | translate }}
          </button>
        </app-empty-state>
      } @else {
        <div
          class="skeleton-stack skeleton-stack--tight"
          role="status"
          [attr.aria-label]="'NOTIFICATIONS.LOADING' | translate"
        >
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="skeleton skeleton-block--md pref-skeleton"></div>
          }
        </div>
      }

      @if (isDev) {
        <!-- Development builds only. -->
        <button
          type="button"
          class="btn-ghost-neutral small pref-test"
          (click)="sendTest()"
          [disabled]="testSending()"
        >
          Send test notification (dev)
        </button>
      }
    </app-modal-shell>
  `,
  styles: `
    .pref-label {
      font-size: var(--text-base);
      font-weight: var(--weight-medium);
      color: var(--text-color);
    }

    .pref-skeleton {
      height: 52px;
    }

    .pref-test {
      margin-top: var(--space-lg);
    }
  `,
})
export class NotificationPreferencesComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/notifications`;
  private readonly isCoach = toSignal(inject(AuthService).isCoach$, { initialValue: false });

  readonly closed = output<void>();
  readonly isDev = isDevMode();
  readonly testSending = signal(false);
  readonly failed = signal(false);
  readonly prefs = signal<NotificationPreferences | null>(null);
  readonly groups = computed(() => GROUPS.filter((g) => !g.coachOnly || this.isCoach()));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.http.get<NotificationPreferences>(`${this.apiUrl}/preferences`).subscribe({
      next: (prefs) => this.prefs.set(prefs),
      error: () => this.failed.set(true),
    });
  }

  toggle(key: PreferenceKey, on: boolean): void {
    const before = this.prefs();
    if (!before) return;
    const wanted = { ...before, [key]: on };
    this.prefs.set(wanted);
    this.http.put<NotificationPreferences>(`${this.apiUrl}/preferences`, wanted).subscribe({
      // Only this switch goes back: another one may have been changed since.
      error: () => this.prefs.update((p) => (p ? { ...p, [key]: !on } : p)),
    });
  }

  sendTest(): void {
    this.testSending.set(true);
    this.http
      .post(`${this.apiUrl}/test`, {})
      .pipe(finalize(() => this.testSending.set(false)))
      .subscribe({ error: () => undefined });
  }
}
