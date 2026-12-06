import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ExplorerChartType } from '../../../../../services/performance-analytics.service';
import { PLOT_H, PlotGeometry } from '../explorer-geometry';

/**
 * Draws one explorer chart from its precomputed geometry: dots (trend, scatter), the rolling
 * average and fitted line, or histogram bars. Clicking a dot opens the session.
 */
@Component({
  selector: 'app-explorer-chart',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './explorer-chart.component.html',
  styleUrls: [
    '../../power-page/power-curve-plot/power-curve-plot.component.css',
    './explorer-chart.component.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerChartComponent {
  readonly type = input.required<ExplorerChartType>();
  readonly geometry = input.required<PlotGeometry>();
  readonly yUnit = input('');
  readonly xUnit = input('');
  readonly ariaLabel = input('');
  readonly openSession = output<string>();

  readonly viewBox = `0 0 1000 ${PLOT_H}`;
}
