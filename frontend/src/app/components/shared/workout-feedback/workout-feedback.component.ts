import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { CalendarService } from '../../../services/calendar.service';
import { ScheduledWorkout, WorkoutFeedback } from '../../../services/coach.service';
import { RovingRadiosDirective } from '../roving-radios/roving-radios.directive';
import { SaveErrorComponent } from '../save-error/save-error.component';

export const FEEDBACK_COMMENT_MAX = 2000;

/** True when the feedback carries at least one value worth sending. */
export function hasFeedbackContent(f: {
  comment?: string | null;
  feeling?: number | null;
  rpe?: number | null;
}): boolean {
  return !!f.comment?.trim() || f.feeling != null || f.rpe != null;
}

/**
 * Athlete feedback on a scheduled workout: how it felt (1–5), optional RPE and a comment.
 * Editable by the athlete (`editable`), read-only for the coach.
 */
@Component({
  selector: 'app-workout-feedback',
  standalone: true,
  imports: [RovingRadiosDirective, TranslatePipe, SaveErrorComponent],
  templateUrl: './workout-feedback.component.html',
  styleUrl: './workout-feedback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutFeedbackComponent {
  private readonly calendarService = inject(CalendarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly feelings = [1, 2, 3, 4, 5];
  readonly rpeScale = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  readonly commentMax = FEEDBACK_COMMENT_MAX;

  readonly feedback = signal<WorkoutFeedback | null>(null);
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly feeling = signal<number | null>(null);
  readonly rpe = signal<number | null>(null);
  readonly comment = signal('');

  /** Save was pressed with nothing to save. */
  readonly nothingToSave = signal(false);
  readonly saveError = signal<unknown>(null);
  /** Something was entered that is not saved: the dialog around asks before closing. */
  readonly dirty = computed(() => {
    const f = this.feedback();
    return (
      this.feeling() !== (f?.feeling ?? null) ||
      this.rpe() !== (f?.rpe ?? null) ||
      this.comment() !== (f?.comment ?? '')
    );
  });

  private readonly status = signal<ScheduledWorkout['status']>('COMPLETED');
  readonly done = computed(() => this.status() === 'COMPLETED');
  readonly titleKey = computed(() =>
    this.done() ? 'WORKOUT_FEEDBACK.TITLE' : 'WORKOUT_FEEDBACK.TITLE_NOT_DONE',
  );

  private workoutId = '';

  @Input({ required: true }) set workout(value: ScheduledWorkout) {
    // A comment being typed survives a change of the same workout (marked as done meanwhile).
    const keepForm = value.id === this.workoutId && this.dirty();
    this.workoutId = value.id;
    this.status.set(value.status);
    this.feedback.set(value.feedback ?? null);
    if (!keepForm) this.resetForm();
  }
  /** The athlete may write; coaches only read. */
  @Input() editable = false;
  @Output() saved = new EventEmitter<ScheduledWorkout>();

  startEditing(): void {
    this.resetForm();
    this.editing.set(true);
  }

  cancel(): void {
    this.editing.set(false);
    this.resetForm();
  }

  setFeeling(value: number): void {
    this.feeling.set(this.feeling() === value ? null : value);
  }

  setRpe(value: number): void {
    this.rpe.set(this.rpe() === value ? null : value);
  }

  setComment(raw: string): void {
    this.comment.set(raw.slice(0, FEEDBACK_COMMENT_MAX));
  }

  canSave(): boolean {
    return (
      !this.saving() &&
      hasFeedbackContent({ comment: this.comment(), feeling: this.feeling(), rpe: this.rpe() })
    );
  }

  save(): void {
    if (this.saving()) return;
    this.nothingToSave.set(!this.canSave());
    if (this.nothingToSave()) return;
    this.saveError.set(null);
    this.saving.set(true);
    this.calendarService
      .saveFeedback(this.workoutId, {
        comment: this.comment().trim() || null,
        feeling: this.feeling(),
        rpe: this.rpe(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.editing.set(false);
          this.feedback.set(updated.feedback ?? null);
          this.saved.emit(updated);
        },
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }

  private resetForm(): void {
    const f = this.feedback();
    this.nothingToSave.set(false);
    this.saveError.set(null);
    this.feeling.set(f?.feeling ?? null);
    this.rpe.set(f?.rpe ?? null);
    this.comment.set(f?.comment ?? '');
  }
}
