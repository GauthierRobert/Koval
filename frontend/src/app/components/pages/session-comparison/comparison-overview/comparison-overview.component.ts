import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { buildMetricRows } from '../comparison.utils';
import { buildInsights } from '../comparison-insights.utils';
import { ComparisonBarsComponent } from '../comparison-bars/comparison-bars.component';
import { ComparisonInsightsComponent } from '../comparison-insights/comparison-insights.component';

/** Overview tab: key takeaways, then one card per metric with every session on the same scale. */
@Component({
  selector: 'app-comparison-overview',
  standalone: true,
  imports: [TranslatePipe, ComparisonBarsComponent, ComparisonInsightsComponent],
  templateUrl: './comparison-overview.component.html',
  styleUrl: './comparison-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonOverviewComponent {
  readonly sessions = input.required<ComparisonSessionEntry[]>();
  readonly sportType = input.required<string>();

  readonly insights = computed(() => buildInsights(this.sessions(), this.sportType()));
  readonly rows = computed(() => buildMetricRows(this.sessions(), this.sportType()));
}
