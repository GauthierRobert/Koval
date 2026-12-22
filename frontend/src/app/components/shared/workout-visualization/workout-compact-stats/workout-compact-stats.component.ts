import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { flattenElements, hasDurationEstimate, Training } from '../../../../models/training.model';
import { WorkoutVizStats } from '../workout-stats.service';
import { formatBlockDuration } from '../workout-visualization.utils';

/** Figures and zone bars under the chart of a workout shown in a narrow column. */
@Component({
  selector: 'app-workout-compact-stats',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  templateUrl: './workout-compact-stats.component.html',
  styleUrl: './workout-compact-stats.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutCompactStatsComponent {
  readonly training = input.required<Training>();
  readonly stats = input.required<WorkoutVizStats>();

  readonly estimated = computed(() => hasDurationEstimate(this.training()));
  readonly blockCount = computed(() => flattenElements(this.training().blocks ?? []).length);
  readonly formatDuration = formatBlockDuration;
}
