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
import { User } from '../../../../services/auth.service';
import { CoachPlanningService, CopyWeekResult } from '../../../../services/coach-planning.service';
import { WeekRangePipe } from '../../../shared/format/when.pipes';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { weekStartKey } from '../coach-compliance-overview/compliance.utils';
import { toDateKey } from '../../../../utils/date.utils';

/**
 * Copies the selected athlete's displayed week to another week and/or other athletes.
 * Copies start as planned workouts; the backend skips trainings the coach cannot read.
 */
@Component({
  selector: 'app-copy-week-modal',
  standalone: true,
  imports: [ModalShellComponent, TranslatePipe, WeekRangePipe],
  templateUrl: './copy-week-modal.component.html',
  styleUrl: './copy-week-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyWeekModalComponent implements OnChanges {
  private readonly planningService = inject(CoachPlanningService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() isOpen = false;
  @Input() sourceAthlete: User | null = null;
  @Input() sourceWeekStart: Date = new Date();
  @Input() athletes: User[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() copied = new EventEmitter<CopyWeekResult>();

  readonly targetWeek = signal('');
  readonly targetIds = signal<ReadonlySet<string>>(new Set());
  readonly saving = signal(false);
  readonly result = signal<CopyWeekResult | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.targetWeek.set(weekStartKey(this.sourceWeekStart, 1));
      this.targetIds.set(new Set(this.sourceAthlete ? [this.sourceAthlete.id] : []));
      this.result.set(null);
      this.saving.set(false);
    }
  }

  get sourceWeekKey(): string {
    return toDateKey(this.sourceWeekStart);
  }

  setTargetWeek(value: string): void {
    this.targetWeek.set(value);
  }

  toggle(athleteId: string): void {
    const next = new Set(this.targetIds());
    if (next.has(athleteId)) next.delete(athleteId);
    else next.add(athleteId);
    this.targetIds.set(next);
  }

  /** The same week onto the same (only) athlete would just duplicate it. */
  isSelfDuplicate(): boolean {
    const ids = this.targetIds();
    return (
      !!this.sourceAthlete &&
      weekStartKey(new Date(this.targetWeek() + 'T00:00:00')) ===
        weekStartKey(this.sourceWeekStart) &&
      ids.has(this.sourceAthlete.id)
    );
  }

  canSubmit(): boolean {
    return (
      !this.saving() &&
      !!this.sourceAthlete &&
      !!this.targetWeek() &&
      this.targetIds().size > 0 &&
      !this.isSelfDuplicate()
    );
  }

  submit(): void {
    if (!this.canSubmit() || !this.sourceAthlete) return;
    this.saving.set(true);
    this.planningService
      .copyWeek({
        sourceAthleteId: this.sourceAthlete.id,
        sourceWeekStart: this.sourceWeekKey,
        targetWeekStart: this.targetWeek(),
        targetAthleteIds: [...this.targetIds()],
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.result.set(res);
          this.copied.emit(res);
        },
        error: () => this.saving.set(false), // surfaced by the error interceptor
      });
  }

  close(): void {
    this.closed.emit();
  }
}
