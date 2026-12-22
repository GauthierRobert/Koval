import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanSportType, TrainingPlan } from '../../../../models/plan.model';
import { PlanService } from '../../../../services/plan.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';

export const MAX_PLAN_WEEKS = 52;

/** "Create manually": names a plan and creates it with empty weeks. */
@Component({
  selector: 'app-plan-create-form',
  standalone: true,
  imports: [FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  templateUrl: './plan-create-form.component.html',
  styleUrl: './plan-create-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanCreateFormComponent {
  private planService = inject(PlanService);
  private destroyRef = inject(DestroyRef);

  readonly created = output<TrainingPlan>();
  readonly closed = output<void>();

  title = '';
  description = '';
  sport: PlanSportType = 'CYCLING';
  weeks: number | null = 4;

  /** Fields left or submitted: only those say what is wrong. */
  readonly checked = signal({ title: false, weeks: false });
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);

  titleWrong(): boolean {
    return this.checked().title && !this.title.trim();
  }

  weeksWrong(): boolean {
    return this.checked().weeks && !this.validWeeks();
  }

  private validWeeks(): boolean {
    const weeks = this.weeks;
    return Number.isInteger(weeks) && weeks! >= 1 && weeks! <= MAX_PLAN_WEEKS;
  }

  leave(field: 'title' | 'weeks'): void {
    // An untouched title is not a mistake yet.
    if (field === 'title' && !this.title) return;
    this.checked.update((checked) => ({ ...checked, [field]: true }));
  }

  create(titleField: HTMLElement, weeksField: HTMLElement): void {
    if (this.saving()) return;
    this.checked.set({ title: true, weeks: true });
    if (!this.title.trim()) return titleField.focus();
    if (!this.validWeeks()) return weeksField.focus();

    const weeks = this.weeks!;
    this.saving.set(true);
    this.saveError.set(null);
    this.planService
      .createPlan({
        title: this.title.trim(),
        description: this.description.trim(),
        sportType: this.sport,
        durationWeeks: weeks,
        weeks: Array.from({ length: weeks }, (_, i) => ({ weekNumber: i + 1, days: [] })),
        athleteIds: [],
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => this.created.emit(plan),
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }
}
