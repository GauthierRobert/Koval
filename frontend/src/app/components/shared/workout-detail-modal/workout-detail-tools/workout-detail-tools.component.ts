import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, tap } from 'rxjs';
import { isOpenStatus, ScheduledWorkout } from '../../../../services/coach.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { CalendarRescheduleModalComponent } from '../../../pages/calendar/reschedule-modal/calendar-reschedule-modal.component';
import { KeepFocusDirective } from '../../keep-focus/keep-focus.directive';
import { IconComponent } from '../../icon/icon.component';

/**
 * The secondary things to do with a planned workout, one row under its title: move it, skip it
 * or take the skip back, open it in the library, take it off the calendar.
 */
@Component({
  selector: 'app-workout-detail-tools',
  standalone: true,
  imports: [CalendarRescheduleModalComponent, IconComponent, KeepFocusDirective, TranslatePipe],
  template: `
    <div class="tools" appKeepFocus>
      @if (open()) {
        <button
          type="button"
          class="tool"
          data-testid="detail-move"
          [disabled]="disabled()"
          (click)="moving.set(true)"
        >
          <svg appIcon="calendar" width="18" height="18" aria-hidden="true"></svg>
          {{ 'WORKOUT_DETAIL.BTN_MOVE' | translate }}
        </button>
        <button
          type="button"
          class="tool"
          data-testid="detail-skip"
          [disabled]="disabled()"
          (click)="skip.emit()"
        >
          <svg appIcon="skip-forward" width="18" height="18" aria-hidden="true"></svg>
          {{ 'WORKOUT_DETAIL.BTN_SKIP' | translate }}
        </button>
      } @else if (workout().status === 'SKIPPED') {
        <button
          type="button"
          class="tool"
          data-testid="detail-unskip"
          [disabled]="disabled()"
          (click)="unskip.emit()"
        >
          <svg appIcon="calendar" width="18" height="18" aria-hidden="true"></svg>
          {{ 'CALENDAR.ACTION_UNSKIP' | translate }}
        </button>
      }
      @if (inLibrary()) {
        <button
          type="button"
          class="tool"
          data-testid="detail-library"
          [disabled]="disabled()"
          [title]="'WORKOUT_DETAIL.BTN_VIEW_IN_LIBRARY' | translate"
          (click)="library.emit()"
        >
          <svg appIcon="external-link" width="18" height="18" aria-hidden="true"></svg>
          {{ 'WORKOUT_DETAIL.BTN_LIBRARY' | translate }}
        </button>
      }
      <button
        type="button"
        class="tool"
        data-testid="detail-remove"
        [disabled]="disabled()"
        [title]="'CALENDAR.ACTION_REMOVE' | translate"
        (click)="remove()"
      >
        <svg appIcon="trash" width="18" height="18" aria-hidden="true"></svg>
        {{ 'WORKOUT_DETAIL.BTN_REMOVE' | translate }}
      </button>
    </div>

    @if (moving()) {
      <app-calendar-reschedule-modal
        [workout]="workout()"
        [save]="move"
        (closed)="moving.set(false)"
      />
    }
  `,
  styles: `
    .tools {
      display: flex;
      gap: var(--space-xs);
    }
    .tool {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-width: 0;
      min-height: 36px;
      padding: 6px 12px;
      border: 0;
      border-radius: var(--radius-md);
      background: var(--overlay-5);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      cursor: pointer;
      transition: background var(--transition-fast);
    }
    .tool svg {
      flex: none;
      color: var(--text-muted);
    }
    .tool:hover:not(:disabled) {
      background: var(--overlay-10);
    }
    .tool:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    @media (max-width: 768px) {
      .tool {
        flex: 1 1 0;
        flex-direction: column;
        gap: 4px;
        min-height: 52px;
        padding: 6px 2px;
      }
    }
    /* Four words in a row on the narrowest phones. */
    @media (max-width: 360px) {
      .tool {
        flex: 1 1 auto;
        font-size: var(--text-xs);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutDetailToolsComponent {
  readonly workout = input.required<ScheduledWorkout>();
  readonly disabled = input(false);
  /** False once the workout was deleted from the library. */
  readonly inLibrary = input(true);
  readonly skip = output<void>();
  readonly unskip = output<void>();
  readonly library = output<void>();
  /** Removing did not work; the reason is for the dialog to show. */
  readonly failed = output<unknown>();
  /** The workout moved or was removed: the dialog has nothing to show. */
  readonly leave = output<void>();

  private readonly actions = inject(ScheduledWorkoutActionsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly moving = signal(false);
  readonly open = computed(() => isOpenStatus(this.workout().status));

  readonly move = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.actions.move(workout, dateKey).pipe(tap(() => this.leave.emit()));

  remove(): void {
    this.actions
      .remove(this.workout(), this.inLibrary())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.leave.emit(),
        error: (error) => this.failed.emit(error),
      });
  }
}
