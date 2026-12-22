import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { AuthService, User } from '../../../../services/auth.service';
import {
  SYNC_PROVIDER_NAMES,
  SyncProviderId,
  WorkoutSyncService,
  WorkoutSyncTarget,
} from '../../../../services/workout-sync.service';

/**
 * "Send to Garmin / Wahoo / …" on an upcoming scheduled workout: one row per connected app, with
 * the workout's status there and a send button when auto-push is off (or the last push failed).
 * A copy sent by hand then follows edits, reschedules and deletion like an automatic one.
 */
@Component({
  selector: 'app-workout-sync-actions',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './workout-sync-actions.component.html',
  styleUrl: './workout-sync-actions.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSyncActionsComponent {
  @Input({ required: true }) set workout(value: ScheduledWorkout) {
    this.workout$.next(value);
  }

  private syncService = inject(WorkoutSyncService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  private workout$ = new BehaviorSubject<ScheduledWorkout | null>(null);
  private refresh$ = new BehaviorSubject<void>(undefined);

  /** Provider currently being sent to. */
  readonly sending = signal<SyncProviderId | null>(null);

  /** The connected apps this workout can go to; null when they could not be loaded. */
  readonly targets$: Observable<WorkoutSyncTarget[] | null> = combineLatest([
    this.workout$,
    this.authService.user$,
    this.refresh$,
  ]).pipe(
    switchMap(([workout, user]) =>
      workout && isSendable(workout, user)
        ? this.syncService.getTargets(workout.id).pipe(catchError(() => of(null)))
        : of([]),
    ),
  );

  retry(): void {
    this.refresh$.next();
  }

  providerName(id: SyncProviderId): string {
    return SYNC_PROVIDER_NAMES[id] ?? id;
  }

  canSend(target: WorkoutSyncTarget): boolean {
    return target.supported && (!target.autoPush || target.status === 'FAILED');
  }

  /** i18n key of the status tag. */
  statusKey(target: WorkoutSyncTarget): string {
    if (!target.supported) return 'WORKOUT_SYNC.STATUS_UNSUPPORTED';
    switch (target.status) {
      case 'SYNCED':
        return 'WORKOUT_SYNC.STATUS_SENT';
      case 'FAILED':
        return 'WORKOUT_SYNC.STATUS_FAILED';
      default:
        return target.autoPush ? 'WORKOUT_SYNC.STATUS_AUTO' : 'WORKOUT_SYNC.STATUS_NOT_SENT';
    }
  }

  isSent(target: WorkoutSyncTarget): boolean {
    return target.status === 'SYNCED';
  }

  send(target: WorkoutSyncTarget): void {
    const workout = this.workout$.value;
    if (!workout || this.sending()) return;
    this.sending.set(target.providerId);
    this.syncService
      .sendAndNotify(workout.id, target.providerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.sending.set(null);
          this.refresh$.next();
        },
        error: () => this.sending.set(null), // surfaced by the error interceptor
      });
  }
}

/** The athlete's own upcoming workout, with at least one app that takes planned workouts. */
function isSendable(workout: ScheduledWorkout, user: User | null): boolean {
  if (!user || workout.athleteId !== user.id || workout.status !== 'PENDING') return false;
  if (workout.scheduledDate < todayKey()) return false;
  const linked = user.linkedAccounts;
  return !!(linked?.garmin || linked?.wahoo || linked?.suunto || linked?.nolioWrite);
}

function todayKey(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
