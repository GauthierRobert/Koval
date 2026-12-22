import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanSportType, TrainingPlan } from '../../../../models/plan.model';
import { PlanService } from '../../../../services/plan.service';
import { CloseOnEscapeDirective } from '../../../shared/close-on-escape/close-on-escape.directive';

/** "Create manually": names a plan and creates it with empty weeks. */
@Component({
  selector: 'app-plan-create-form',
  standalone: true,
  imports: [FormsModule, TranslatePipe, CloseOnEscapeDirective],
  templateUrl: './plan-create-form.component.html',
  styleUrl: './plan-create-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanCreateFormComponent {
  private planService = inject(PlanService);
  private destroyRef = inject(DestroyRef);

  readonly created = output<TrainingPlan>();
  readonly cancelled = output<void>();

  title = '';
  description = '';
  sport: PlanSportType = 'CYCLING';
  weeks = 4;
  readonly saving = signal(false);

  /** Focus the title as soon as the form renders. */
  @ViewChild('planTitle') set planTitleInput(el: ElementRef<HTMLInputElement> | undefined) {
    el?.nativeElement.focus();
  }

  create(): void {
    if (!this.title.trim() || this.saving()) return;
    this.saving.set(true);
    this.planService
      .createPlan({
        title: this.title.trim(),
        description: this.description.trim(),
        sportType: this.sport,
        durationWeeks: this.weeks,
        weeks: Array.from({ length: this.weeks }, (_, i) => ({ weekNumber: i + 1, days: [] })),
        athleteIds: [],
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => this.created.emit(plan),
        // The error interceptor shows the toast; what was typed stays.
        error: () => this.saving.set(false),
      });
  }
}
