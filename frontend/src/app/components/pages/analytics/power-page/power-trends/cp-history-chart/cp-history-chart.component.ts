import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { CriticalPowerPoint } from '../../../../../../services/performance-analytics.service';
import { CP_CHART_H, cpGeometry, fromFirstCp, monthLabel } from '../power-trends.utils';

/** Critical power month by month against the saved FTP, with W′ and the bests behind it. */
@Component({
  selector: 'app-cp-history-chart',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  templateUrl: './cp-history-chart.component.html',
  styleUrls: [
    '../../power-curve-plot/power-curve-plot.component.css',
    './cp-history-chart.component.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CpHistoryChartComponent {
  readonly points = input.required<CriticalPowerPoint[]>();
  readonly windowDays = input(90);

  readonly viewBox = `0 0 1000 ${CP_CHART_H}`;
  readonly geometry = computed(() => cpGeometry(fromFirstCp(this.points())));
  /** Months with a CP, most recent first. */
  readonly rows = computed(() =>
    [...this.points()]
      .reverse()
      .filter((p) => p.cp !== null)
      .map((p) => ({ ...p, label: monthLabel(p.month) })),
  );
}
