import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanAnalytics, PlanWeekAnalytics } from '../../../../models/plan.model';

/**
 * Load done against the load planned, week by week. The headline only counts finished weeks:
 * against the whole plan, an athlete on track in week 2 would read as failing.
 */
@Component({
  selector: 'app-plan-analytics-panel',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './plan-analytics-panel.component.html',
  styleUrl: './plan-analytics-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanAnalyticsPanelComponent {
  readonly analytics = input.required<PlanAnalytics>();
  /** Week still in progress; null when every week shown is over. */
  readonly runningWeek = input<number | null>(null);

  readonly view = computed(() => {
    const a = this.analytics();
    const running = this.runningWeek();
    const shown = a.weeklyBreakdown.filter((w) => running === null || w.weekNumber <= running);
    const finished = shown.filter((w) => w.weekNumber !== running);
    const sum = (weeks: PlanWeekAnalytics[], of: (w: PlanWeekAnalytics) => number): number =>
      weeks.reduce((total, w) => total + of(w), 0);
    const target = sum(finished, (w) => w.targetTss ?? 0);
    // Only the weeks with a target can be compared with it.
    const actual = sum(finished, (w) => (w.targetTss ? w.actualTss : 0));
    const max = Math.max(1, ...shown.map((w) => Math.max(w.targetTss ?? 0, w.actualTss)));
    return {
      summary: target ? { actual, target, percent: Math.round((actual / target) * 100) } : null,
      weeks: shown.map((w) => ({
        ...w,
        running: w.weekNumber === running,
        track: ((w.targetTss ?? w.actualTss) / max) * 100,
        fill: w.targetTss
          ? Math.min(100, (w.actualTss / w.targetTss) * 100)
          : w.actualTss > 0
            ? 100
            : 0,
        level: w.weekNumber === running ? 'running' : level(w),
      })),
    };
  });
}

function level(week: PlanWeekAnalytics): 'good' | 'fair' | 'low' {
  if (!week.targetTss || week.adherencePercent > 80) return 'good';
  return week.adherencePercent >= 50 ? 'fair' : 'low';
}
