import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { User } from '../../../../services/auth.service';
import { TrainingService } from '../../../../services/training.service';
import { DirectMessageModalComponent } from '../../../shared/direct-message-modal/direct-message-modal.component';
import { InviteCodeModalComponent } from '../../../shared/invite-code-modal/invite-code-modal.component';
import { ShareTrainingModalComponent } from '../../../shared/share-training-modal/share-training-modal.component';
import { AssignGroupModalComponent } from '../assign-group-modal/assign-group-modal.component';
import { CoachRosterStore } from '../coach-roster.store';
import { CoachWorkoutActionsService } from '../coach-workout-actions.service';
import { CopyWeekModalComponent } from '../copy-week-modal/copy-week-modal.component';

/**
 * The coach page's dialogs about athletes and groups: inviting, writing to one, copying a week,
 * assigning to a group, sharing a workout. The ones about a planned workout are in WorkoutDialogs.
 */
@Component({
  selector: 'app-roster-dialogs',
  standalone: true,
  imports: [
    AsyncPipe,
    AssignGroupModalComponent,
    CopyWeekModalComponent,
    DirectMessageModalComponent,
    InviteCodeModalComponent,
    ShareTrainingModalComponent,
  ],
  templateUrl: './roster-dialogs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RosterDialogsComponent implements OnInit {
  readonly roster = inject(CoachRosterStore);
  readonly workoutActions = inject(CoachWorkoutActionsService);
  private readonly trainingService = inject(TrainingService);

  /** The athlete open on the page, if any, and the week shown for them. */
  readonly selected = input<User | null>(null);
  readonly weekStart = input.required<Date>();
  /** A workout was planned for a group: how many athletes got it. */
  readonly assigned = output<number>();

  readonly open = signal<'copy-week' | 'assign-group' | 'invite' | 'share' | null>(null);
  /** The athlete the message dialog writes to, or null when it is closed. */
  readonly messageTarget = signal<User | null>(null);

  readonly trainings$ = this.trainingService.trainings$;
  readonly trainingsPhase$ = this.trainingService.trainingsPhase$;

  ngOnInit(): void {
    this.loadTrainings();
  }

  loadTrainings(): void {
    this.trainingService.loadTrainings();
  }

  copyWeek(): void {
    this.open.set('copy-week');
  }

  assignGroup(): void {
    this.open.set('assign-group');
  }

  invite(): void {
    this.open.set('invite');
  }

  share(): void {
    this.open.set('share');
  }

  message(athleteId: string): void {
    this.messageTarget.set(this.roster.findAthlete(athleteId) ?? null);
  }

  close(): void {
    this.open.set(null);
  }

  onGroupAssigned(count: number): void {
    this.close();
    this.workoutActions.notifyChanged();
    this.assigned.emit(count);
  }
}
