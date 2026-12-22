import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';

/** Same colours as everywhere: accent = in progress, green = done, grey = waiting or over. */
const TONES: Partial<Record<TrainingPlan['status'], string>> = {
  ACTIVE: 'ui-tag--accent',
  COMPLETED: 'ui-tag--success',
};

/** Where a plan stands: draft, active, paused, completed or cancelled. */
@Component({
  selector: 'app-plan-status-tag',
  standalone: true,
  imports: [TranslatePipe],
  template: `<span class="ui-tag" [class]="tone()">{{
    'PLANS.STATUS_' + status() | translate
  }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanStatusTagComponent {
  readonly status = input.required<TrainingPlan['status']>();
  readonly tone = computed(() => TONES[this.status()] ?? '');
}
