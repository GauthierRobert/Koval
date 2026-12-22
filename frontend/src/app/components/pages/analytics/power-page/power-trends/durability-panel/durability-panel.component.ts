import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Durability } from '../../../../../../services/performance-analytics.service';
import { DURABILITY_LEVELS, durabilityBars, durabilityMonthRows } from '../power-trends.utils';
import { PercentTextPipe } from '../../../../../../utils/percent.pipe';

/**
 * Durability: how the best 5 and 20 minute power hold up after 1000, 2000 and 3000 kJ of work,
 * over the range and month by month.
 */
@Component({
  selector: 'app-durability-panel',
  standalone: true,
  imports: [PercentTextPipe, DecimalPipe, TranslatePipe],
  templateUrl: './durability-panel.component.html',
  styleUrl: './durability-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DurabilityPanelComponent {
  readonly durability = input.required<Durability>();

  readonly levels = DURABILITY_LEVELS;
  readonly bars = computed(() => durabilityBars(this.durability().levels));
  readonly months = computed(() => [...durabilityMonthRows(this.durability().months)].reverse());
}
