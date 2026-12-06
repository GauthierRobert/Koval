import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { Group } from '../../../../services/group.service';
import { Training } from '../../../../models/training.model';
import { CoachPlanningService } from '../../../../services/coach-planning.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { toDateKey } from '../../../../utils/date.utils';

/** Assigns one workout to every athlete of one of the coach's groups on a date. */
@Component({
  selector: 'app-assign-group-modal',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent],
  templateUrl: './assign-group-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssignGroupModalComponent implements OnChanges {
  private readonly planningService = inject(CoachPlanningService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() isOpen = false;
  @Input() groups: Group[] = [];
  @Input() trainings: Training[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() assigned = new EventEmitter<number>();

  readonly groupId = signal('');
  readonly trainingId = signal('');
  readonly date = signal('');
  readonly notes = signal('');
  readonly saving = signal(false);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.groupId.set('');
      this.trainingId.set('');
      this.date.set(toDateKey(new Date()));
      this.notes.set('');
      this.saving.set(false);
    }
  }

  /** Groups with at least one athlete: assigning to an empty group does nothing. */
  get assignableGroups(): Group[] {
    return this.groups.filter((g) => (g.athleteIds?.length ?? 0) > 0);
  }

  canSubmit(): boolean {
    return !this.saving() && !!this.groupId() && !!this.trainingId() && !!this.date();
  }

  submit(): void {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.planningService
      .assignToGroup({
        groupId: this.groupId(),
        trainingId: this.trainingId(),
        scheduledDate: this.date(),
        notes: this.notes().trim() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.assigned.emit(created.length);
        },
        error: () => this.saving.set(false), // surfaced by the error interceptor
      });
  }

  close(): void {
    this.closed.emit();
  }
}
