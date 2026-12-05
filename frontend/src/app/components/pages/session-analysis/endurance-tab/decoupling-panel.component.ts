import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { DecouplingAnalysis, DecouplingHalf } from '../analysis/decoupling';
import { formatPaceValue } from '../analysis/series';
import { DriftChartComponent } from './drift-chart.component';

/**
 * Aerobic decoupling: did the same heart rate buy less output as the session went on?
 * Shows the verdict, the two halves side by side and output vs heart rate over time.
 */
@Component({
  selector: 'app-decoupling-panel',
  standalone: true,
  imports: [TranslatePipe, AnalysisPanelComponent, DriftChartComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.ENDURANCE.DECOUPLING_TITLE' | translate"
      [subtitle]="
        (data().usePower
          ? 'ANALYSIS.ENDURANCE.DECOUPLING_SUB_POWER'
          : 'ANALYSIS.ENDURANCE.DECOUPLING_SUB_PACE'
        ) | translate
      "
    >
      <div class="decoupling-body">
        <div class="summary">
          <div class="verdict">
            <span class="big"
              >{{ data().pct > 0 ? '+' : '' }}{{ data().pct.toFixed(1) }}<small>%</small></span
            >
            <span class="level" [attr.data-level]="data().level">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                @if (data().level === 'good') {
                  <path d="M3.5 8.5l3 3 6-7" />
                } @else {
                  <path d="M8 3.5v5.5M8 12v.5" />
                }
              </svg>
              {{ 'ANALYSIS.ENDURANCE.LEVEL_' + data().level.toUpperCase() | translate }}
            </span>
          </div>
          <p class="explain">
            {{ 'ANALYSIS.ENDURANCE.LEVEL_' + data().level.toUpperCase() + '_DETAIL' | translate }}
          </p>

          <div
            class="halves"
            role="table"
            [attr.aria-label]="'ANALYSIS.ENDURANCE.HALVES' | translate"
          >
            <div class="h-row head" role="row">
              <span role="columnheader"></span>
              <span role="columnheader">{{ 'ANALYSIS.ENDURANCE.FIRST_HALF' | translate }}</span>
              <span role="columnheader">{{ 'ANALYSIS.ENDURANCE.SECOND_HALF' | translate }}</span>
              <span role="columnheader">{{ 'ANALYSIS.ENDURANCE.CHANGE' | translate }}</span>
            </div>
            <div class="h-row" role="row">
              <span role="rowheader">{{
                (data().usePower ? 'ANALYSIS.HERO.NP' : 'ANALYSIS.METRIC_PACE') | translate
              }}</span>
              <span role="cell">{{ output(data().first) }}</span>
              <span role="cell">{{ output(data().second) }}</span>
              <span role="cell" class="delta">{{ outputChange() }}</span>
            </div>
            <div class="h-row" role="row">
              <span role="rowheader">{{ 'ANALYSIS.HERO.AVG_HR' | translate }}</span>
              <span role="cell">{{ round(data().first.hr) }} bpm</span>
              <span role="cell">{{ round(data().second.hr) }} bpm</span>
              <span role="cell" class="delta" [class.up]="hrChange().up">{{
                hrChange().label
              }}</span>
            </div>
          </div>
        </div>
        @if (data().points.length > 2) {
          <app-drift-chart [data]="data()" />
        }
      </div>
    </app-analysis-panel>
  `,
  styleUrl: './endurance.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecouplingPanelComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly round = Math.round;

  output(h: DecouplingHalf): string {
    if (this.data().usePower) return `${Math.round(h.output)} W`;
    return h.output > 0 ? `${formatPaceValue(1000 / h.output)} /km` : '—';
  }

  /** Second half vs first: % for power, seconds per km for pace (positive = slower). */
  readonly outputChange = computed(() => {
    const { usePower, first, second } = this.data();
    if (usePower) return signed(((second.output - first.output) / first.output) * 100, '%');
    if (first.output <= 0 || second.output <= 0) return '—';
    return signed(1000 / second.output - 1000 / first.output, ' s/km');
  });

  readonly hrChange = computed(() => {
    const { first, second } = this.data();
    const pct = ((second.hr - first.hr) / first.hr) * 100;
    return { label: signed(pct, '%'), up: Math.round(pct) > 0 };
  });
}

function signed(v: number, unit: string): string {
  const r = Math.round(v);
  if (r === 0) return `0${unit}`;
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}${unit}`;
}
