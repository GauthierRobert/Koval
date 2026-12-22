import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { CadenceDistribution } from '../analysis/power';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

/** Time spent in each cadence band, with the average, the most-used band and coasting share. */
@Component({
  selector: 'app-cadence-panel',
  standalone: true,
  imports: [PercentTextPipe, TranslatePipe, AnalysisPanelComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.ENDURANCE.CADENCE_TITLE' | translate"
      [subtitle]="'ANALYSIS.ENDURANCE.CADENCE_SUBTITLE' | translate"
    >
      <dl class="stats">
        <div class="stat">
          <dt>{{ 'ANALYSIS.ENDURANCE.CADENCE_AVG' | translate }}</dt>
          <dd>
            {{ data().avg }}<small>{{ data().unit }}</small>
          </dd>
        </div>
        <div class="stat">
          <dt>{{ 'ANALYSIS.ENDURANCE.CADENCE_PEAK' | translate }}</dt>
          <dd>
            {{ data().peak.from }}–{{ data().peak.to }}<small>{{ data().unit }}</small>
          </dd>
        </div>
        @if (data().unit === 'rpm') {
          <div class="stat">
            <dt>{{ 'ANALYSIS.ENDURANCE.COASTING' | translate }}</dt>
            <dd>{{ data().coastingPct | pct }}</dd>
          </div>
        }
      </dl>
      <div class="hist" role="list">
        @for (b of bars(); track b.from) {
          <div
            class="bin"
            role="listitem"
            [class.peak]="b.from === data().peak.from"
            [attr.aria-label]="b.from + '–' + b.to + ' ' + data().unit + ': ' + (b.pct | pct)"
          >
            <span class="bar" [style.height.%]="b.h"></span>
          </div>
        }
      </div>
      <div class="hist-axis" aria-hidden="true">
        @for (b of bars(); track b.from) {
          <span>{{ b.showLabel ? b.from : '' }}</span>
        }
      </div>
    </app-analysis-panel>
  `,
  styleUrl: './endurance.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CadencePanelComponent {
  readonly data = input.required<CadenceDistribution>();

  readonly bars = computed(() => {
    const bins = this.data().bins;
    const max = Math.max(...bins.map((b) => b.pct), 1);
    const every = Math.max(1, Math.ceil(bins.length / 8));
    return bins.map((b, i) => ({
      ...b,
      h: Math.max(1.5, (b.pct / max) * 100),
      showLabel: i % every === 0,
    }));
  });
}
