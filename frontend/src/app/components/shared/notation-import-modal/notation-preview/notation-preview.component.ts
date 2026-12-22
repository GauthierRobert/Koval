import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDuration } from '../../format/format.utils';
import { NotationErrorPipe } from '../../format/server-text.pipes';
import { formatKm } from '../../workout-sheet/workout-sheet-format';
import { SportIconComponent } from '../../sport-icon/sport-icon.component';
import {
  BatchPreviewResponse,
  NotationLineError,
  PlanPreviewResponse,
  WorkoutPreview,
} from '../../../../models/notation.model';
import { CountKeyPipe } from '../../format/count-key.pipe';

/** Duration ("1h 05m"), or a distance when the workout has no duration. */
export function formatAmount(
  w: Pick<WorkoutPreview, 'durationSeconds' | 'distanceMeters'>,
): string {
  if (w.durationSeconds) return formatDuration(w.durationSeconds);
  return w.distanceMeters ? formatKm(w.distanceMeters) : '—';
}

/** What an import will create (workouts, and the weeks of a plan) and the errors to fix first. */
@Component({
  selector: 'app-notation-preview',
  standalone: true,
  imports: [CountKeyPipe, NotationErrorPipe, TranslatePipe, SportIconComponent],
  templateUrl: './notation-preview.component.html',
  styleUrl: './notation-preview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotationPreviewComponent {
  readonly batch = input<BatchPreviewResponse | null>(null);
  readonly plan = input<PlanPreviewResponse | null>(null);
  /** An error was clicked: the 1-based line of the text to show. */
  readonly lineSelected = output<number>();

  readonly amount = formatAmount;

  /** Workouts on the calendar, the same one counted every time it is planned. */
  planned(plan: PlanPreviewResponse): number {
    const days = plan.weeks.flatMap((w) => w.days);
    return days.reduce((count, d) => count + d.workouts.length, 0);
  }

  errorLabel(e: NotationLineError): string {
    return e.line > 0 ? `L${e.line}` : '—';
  }
}
