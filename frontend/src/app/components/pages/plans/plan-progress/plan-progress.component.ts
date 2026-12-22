import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanProgress } from '../../../../models/plan.model';

/** Workouts of the plan done so far, as a bar and a sentence. */
@Component({
  selector: 'app-plan-progress',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @let pr = progress();
    <div
      class="bar"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-valuenow]="pr.completionPercent"
      [attr.aria-label]="'PLANS.PROGRESS' | translate"
    >
      <span [style.width.%]="pr.completionPercent"></span>
    </div>
    <p>
      <strong>{{
        'PLANS.DONE_OF' | translate: { done: pr.completedWorkouts, total: pr.totalWorkouts }
      }}</strong>
      @if (pr.missedWorkouts) {
        · {{ pr.missedWorkouts }} {{ 'PLANS.MISSED' | translate }}
      }
      @if (pr.skippedWorkouts) {
        · {{ pr.skippedWorkouts }} {{ 'PLANS.SKIPPED' | translate }}
      }
    </p>
  `,
  styleUrl: './plan-progress.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanProgressComponent {
  readonly progress = input.required<PlanProgress>();
}
