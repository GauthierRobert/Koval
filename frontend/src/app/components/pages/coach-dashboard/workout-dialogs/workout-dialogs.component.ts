import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateService } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { toDateKey } from '../../../../utils/date.utils';
import { TrainingActionModalComponent } from '../../../shared/training-action-modal/training-action-modal.component';
import { workoutTitle } from '../athlete-overview-tab/week-board.utils';
import { CoachRosterStore } from '../coach-roster.store';
import { CoachWorkoutActionsService } from '../coach-workout-actions.service';
import { CoachWorkoutModalComponent } from '../coach-workout-modal/coach-workout-modal.component';

/** What the assign dialog was opened with. */
interface Assignment {
  readonly athletes: User[];
  readonly title?: string;
  readonly date?: string;
  readonly trainingId?: string;
  /** The workout the new one stands in for; it goes once the new one is planned. */
  readonly replacing?: ScheduledWorkout;
  /** Nothing on screen will show the new workout, so a toast says it is planned. */
  readonly announce: boolean;
}

/** The planned-workout dialogs of the coach page: its details, and assigning or replacing one. */
@Component({
  selector: 'app-workout-dialogs',
  standalone: true,
  imports: [TrainingActionModalComponent, CoachWorkoutModalComponent],
  templateUrl: './workout-dialogs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutDialogsComponent {
  private readonly roster = inject(CoachRosterStore);
  private readonly workoutActions = inject(CoachWorkoutActionsService);
  private readonly toasts = inject(ErrorToastService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly translate = inject(TranslateService);

  /** The athlete open on the page, if any. */
  readonly selected = input<User | null>(null);
  readonly messageAthlete = output<string>();
  /** The recorded session of a completed workout. */
  readonly openSession = output<string>();

  /** The workout whose details are open, or null. */
  readonly opened = signal<ScheduledWorkout | null>(null);
  readonly assignment = signal<Assignment | null>(null);

  readonly assignees = computed(() => {
    const selected = this.selected();
    return this.assignment()?.athletes ?? (selected ? [selected] : undefined);
  });

  open(workout: ScheduledWorkout): void {
    this.opened.set(workout);
  }

  /** For the open athlete: the week next to the dialog shows the result. */
  assignToOpenAthlete(date?: string): void {
    const athlete = this.selected();
    if (athlete) this.assignment.set({ athletes: [athlete], date, announce: false });
  }

  assign(athletes: User[]): void {
    if (athletes.length > 0) this.assignment.set({ athletes, announce: true });
  }

  /** From the weekly overview: an athlete without a plan. */
  assignTo(athleteId: string): void {
    const athlete = this.roster.findAthlete(athleteId);
    if (athlete) this.assign([athlete]);
  }

  /** Picks another workout for the same day; the old one goes once the new one is planned. */
  replace(workout: ScheduledWorkout): void {
    // A missed workout is replaced by one that can still be done.
    const today = toDateKey(new Date());
    this.assignInPlaceOf(workout, {
      replacing: workout,
      title: this.translate.instant('COACH_WORKOUT.REPLACE_TITLE', {
        title: workoutTitle(workout),
      }),
      date: workout.scheduledDate < today ? today : workout.scheduledDate,
    });
  }

  /** Plans a skipped workout again; what the athlete said about the first one stays. */
  planAgain(workout: ScheduledWorkout): void {
    this.assignInPlaceOf(workout, { trainingId: workout.trainingId });
  }

  private assignInPlaceOf(workout: ScheduledWorkout, extra: Partial<Assignment>): void {
    const athlete = this.roster.findAthlete(workout.athleteId);
    this.opened.set(null);
    if (athlete) this.assignment.set({ athletes: [athlete], announce: true, ...extra });
  }

  onAssigned(): void {
    const done = this.assignment();
    this.assignment.set(null);
    this.roster.exitMultiSelect();
    if (done?.replacing) {
      this.finishReplace(done.replacing);
      return;
    }
    if (done?.announce) this.sayAssigned(done.athletes.length);
    // The week next to the dialog shows it; a screen reader hears it.
    else void this.announcer.announce(this.translate.instant('COACH_BULK.ASSIGN_GROUP_DONE_ONE'));
    this.workoutActions.notifyChanged();
  }

  sayAssigned(count: number): void {
    const key = count === 1 ? 'ASSIGN_GROUP_DONE_ONE' : 'ASSIGN_GROUP_DONE';
    this.toasts.show(this.translate.instant(`COACH_BULK.${key}`, { count }), 'success', 4000);
  }

  athleteName(athleteId: string): string {
    const athlete = this.roster.findAthlete(athleteId);
    return athlete?.displayName || athlete?.alias || '';
  }

  onMessage(workout: ScheduledWorkout): void {
    this.opened.set(null);
    this.messageAthlete.emit(workout.athleteId);
  }

  onOpenSession(sessionId: string): void {
    this.opened.set(null);
    this.openSession.emit(sessionId);
  }

  private finishReplace(replaced: ScheduledWorkout): void {
    this.workoutActions.finishReplace(replaced).subscribe({
      // Removing the old one failed: both are planned, which the reloaded week shows.
      error: () => {
        this.toasts.show(
          this.translate.instant('COACH_WORKOUT.REPLACE_HALF_DONE', {
            title: workoutTitle(replaced),
          }),
        );
        this.workoutActions.notifyChanged();
      },
    });
  }
}
