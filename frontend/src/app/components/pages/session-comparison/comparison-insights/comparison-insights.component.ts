import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Insight } from '../comparison-insights.utils';

/** "Key takeaways": the comparison summarised in a few sentences, before any chart. */
@Component({
  selector: 'app-comparison-insights',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './comparison-insights.component.html',
  styleUrl: './comparison-insights.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonInsightsComponent {
  readonly insights = input.required<Insight[]>();
}
