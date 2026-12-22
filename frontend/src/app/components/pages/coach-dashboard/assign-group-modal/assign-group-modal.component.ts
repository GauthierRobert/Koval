import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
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
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { focusFirstInvalid } from '../../../../utils/focus-invalid.util';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { toDateKey } from '../../../../utils/date.utils';

/** Assigns one workout to every athlete of one of the coach's groups on a date. */
@Component({
  selector: 'app-assign-group-modal',
  standalone: true,
  imports: [TranslatePipe, LoadErrorComponent, ModalShellComponent, SaveErrorComponent],
  templateUrl: './assign-group-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssignGroupModalComponent implements OnChanges {
  private readonly planningService = inject(CoachPlanningService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  @Input() isOpen = false;
  @Input() groups: Group[] = [];
  @Input() trainings: Training[] = [];
  @Input() trainingsPhase: LoadPhase = 'ready';
  @Output() retryTrainings = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();
  @Output() assigned = new EventEmitter<number>();

  readonly groupId = signal('');
  readonly trainingId = signal('');
  readonly date = signal('');
  readonly notes = signal('');
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  /** Pressed too early: says what is missing, next to it. */
  readonly attempted = signal(false);
  today = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.groupId.set('');
      this.trainingId.set('');
      this.today = toDateKey(new Date());
      this.date.set(this.today);
      this.attempted.set(false);
      this.saveError.set(null);
      this.notes.set('');
      this.saving.set(false);
    }
  }

  /** Groups with at least one athlete: assigning to an empty group does nothing. */
  get assignableGroups(): Group[] {
    return this.groups.filter((g) => (g.athleteIds?.length ?? 0) > 0);
  }

  /** There is something to choose from. */
  canFill(): boolean {
    if (this.assignableGroups.length === 0 || this.trainingsPhase === 'failed') return false;
    return this.trainingsPhase === 'loading' || this.trainings.length > 0;
  }

  athleteCount(): number {
    return this.groups.find((g) => g.id === this.groupId())?.athleteIds?.length ?? 0;
  }

  hasChanges(): boolean {
    return !!this.groupId() || !!this.trainingId() || !!this.notes().trim();
  }

  submit(): void {
    if (this.saving()) return;
    if (!this.groupId() || !this.trainingId() || !this.date()) {
      this.attempted.set(true);
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.saveError.set(null);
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
        error: (err: unknown) => {
          this.saving.set(false);
          this.saveError.set(err);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
