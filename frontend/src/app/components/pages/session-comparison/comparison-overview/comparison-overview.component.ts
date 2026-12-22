import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { buildMetricRows } from '../comparison.utils';
import { buildInsights } from '../comparison-insights.utils';
import { ComparisonTableComponent } from '../comparison-table/comparison-table.component';
import { ComparisonInsightsComponent } from '../comparison-insights/comparison-insights.component';

/** Overview tab: key takeaways, then the figures side by side in one table. */
@Component({
  selector: 'app-comparison-overview',
  standalone: true,
  imports: [TranslatePipe, ComparisonTableComponent, ComparisonInsightsComponent],
  templateUrl: './comparison-overview.component.html',
  styleUrl: './comparison-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonOverviewComponent {
  readonly sessions = input.required<ComparisonSessionEntry[]>();
  readonly sportType = input.required<string>();

  readonly insights = computed(() => buildInsights(this.sessions(), this.sportType()));
  readonly rows = computed(() => buildMetricRows(this.sessions(), this.sportType()));
  /** The rows whose name needs a word of explanation. */
  readonly hints = computed(() => this.rows().filter((r) => !!r.hintKey));
}
