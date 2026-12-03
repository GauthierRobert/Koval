import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { PlanAnalytics, PlanWeekAnalytics } from '../../../../models/plan.model';

/** Planned vs. actual load of an active/completed plan, week by week. */
@Component({
  selector: 'app-plan-analytics-panel',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './plan-analytics-panel.component.html',
  styleUrl: './plan-analytics-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanAnalyticsPanelComponent {
  @Input({ required: true }) analytics!: PlanAnalytics;

  adherenceColor(percent: number): string {
    if (percent > 80) return 'var(--success-color)';
    if (percent >= 50) return 'var(--warning-color, var(--accent-color))';
    return 'var(--danger-color)';
  }

  tssBarWidth(week: PlanWeekAnalytics, maxTss: number): number {
    const value = week.targetTss ?? week.actualTss;
    return maxTss > 0 ? (value / maxTss) * 100 : 0;
  }

  tssFilledWidth(week: PlanWeekAnalytics): number {
    if (!week.targetTss) return week.actualTss > 0 ? 100 : 0;
    return Math.min((week.actualTss / week.targetTss) * 100, 100);
  }

  maxTss(analytics: PlanAnalytics): number {
    return Math.max(
      ...analytics.weeklyBreakdown.map((w) => Math.max(w.targetTss ?? 0, w.actualTss)),
      1,
    );
  }
}
