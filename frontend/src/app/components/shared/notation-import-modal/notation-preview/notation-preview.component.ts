import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../sport-icon/sport-icon.component';
import {
  BatchPreviewResponse,
  NotationLineError,
  PlanPreviewResponse,
  WorkoutPreview,
} from '../../../../models/notation.model';

/** Duration as "1h05" / "45min", or a distance when the workout has no duration. */
export function formatAmount(
  w: Pick<WorkoutPreview, 'durationSeconds' | 'distanceMeters'>,
): string {
  const s = w.durationSeconds ?? 0;
  if (s > 0) {
    const min = Math.round(s / 60);
    return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min}min`;
  }
  const m = w.distanceMeters ?? 0;
  return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : m > 0 ? `${m}m` : '—';
}

/** What an import will create (workouts, and the weeks of a plan) and the errors to fix first. */
@Component({
  selector: 'app-notation-preview',
  standalone: true,
  imports: [TranslatePipe, SportIconComponent],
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
