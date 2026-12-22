import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PmcDataPoint } from '../../../services/metrics.service';
import { RaceGoal } from '../../../services/race-goal.service';
import { FormChartComponent } from '../form-chart/form-chart.component';
import { raceMarkers } from '../form-chart/marker-lanes';

/** An athlete's form with their races marked: what the coach sees is the chart of the Form page. */
@Component({
  selector: 'app-pmc-chart',
  standalone: true,
  imports: [FormChartComponent],
  template: `<app-form-chart [points]="points()" [markers]="markers()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PmcChartComponent {
  readonly data = input<PmcDataPoint[] | null>([]);
  readonly goals = input<RaceGoal[] | null>([]);

  readonly points = computed(() => this.data() ?? []);
  readonly markers = computed(() => raceMarkers(this.points(), this.goals() ?? []));
}
