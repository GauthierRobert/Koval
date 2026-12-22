import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { DecouplingAnalysis, DecouplingHalf } from '../analysis/decoupling';
import { formatPaceValue } from '../analysis/series';
import { DecouplingGaugeComponent } from './decoupling-gauge.component';
import { DriftChartComponent } from './drift-chart.component';

import { IconComponent } from '../../../shared/icon/icon.component';
import { formatFixed } from '../../../shared/format/format.utils';
import { formatPercent, percentSign } from '../../../../utils/percent.util';

/** One line of the halves comparison. */
interface CompareRow {
  labelKey: string;
  first: string;
  second: string;
  change: string;
  /** Efficiency row: the figure the decoupling is computed from. */
  key?: boolean;
  /** Change that counts against the athlete (efficiency down, heart rate up). */
  worse?: boolean;
}

/**
 * Aerobic decoupling: did the same heart rate buy less output as the session went on?
 * The verdict on its scale, the halves compared (efficiency first, since that is what is
 * measured), what was left out, then heart rate and output over time.
 */
@Component({
  selector: 'app-decoupling-panel',
  standalone: true,
  imports: [
    IconComponent,
    TranslatePipe,
    AnalysisPanelComponent,
    DecouplingGaugeComponent,
    DriftChartComponent,
  ],
  templateUrl: './decoupling-panel.component.html',
  styleUrl: './endurance.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecouplingPanelComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly signedPct = computed(() => {
    const p = this.data().pct;
    return `${p > 0 ? '+' : p < 0 ? '−' : ''}${formatPercent(Math.abs(p), 1)}`;
  });

  readonly rows = computed<CompareRow[]>(() => {
    const { usePower, gradeAdjusted, first, second } = this.data();
    const efChange = ((second.ef - first.ef) / first.ef) * 100;
    const hrChange = second.hr - first.hr;
    // Runs: metres per heartbeat (speed × 60 / bpm) reads better than m/s per bpm.
    const ef = (h: DecouplingHalf) =>
      usePower ? `${formatFixed(h.ef, 2)} W/bpm` : `${formatFixed(h.ef * 60, 2)} m`;
    const output = (h: DecouplingHalf) =>
      usePower ? `${Math.round(h.output)} W` : `${formatPaceValue(1000 / h.output)} /km`;
    const outChange = usePower
      ? signed(((second.output - first.output) / first.output) * 100, percentSign())
      : signed(1000 / second.output - 1000 / first.output, ' s/km');
    return [
      {
        labelKey: usePower ? 'ANALYSIS.ENDURANCE.EF_POWER' : 'ANALYSIS.ENDURANCE.EF_PACE',
        first: ef(first),
        second: ef(second),
        change: signed(efChange, percentSign(), 1),
        key: true,
        worse: efChange <= -0.05,
      },
      {
        labelKey: usePower
          ? 'ANALYSIS.HERO.NP'
          : gradeAdjusted
            ? 'ANALYSIS.ENDURANCE.GAP'
            : 'ANALYSIS.METRIC_PACE',
        first: output(first),
        second: output(second),
        change: outChange,
      },
      {
        labelKey: 'ANALYSIS.HERO.AVG_HR',
        first: `${Math.round(first.hr)} bpm`,
        second: `${Math.round(second.hr)} bpm`,
        change: signed(hrChange, ' bpm'),
        worse: Math.round(hrChange) > 0,
      },
    ];
  });

  /** What the figure is computed from, as short chips. */
  readonly method = computed(() => {
    const d = this.data();
    const min = (s: number) => Math.round(s / 60);
    const chips: { key: string; params?: Record<string, number> }[] = [
      { key: 'ANALYSIS.ENDURANCE.METHOD_ANALYSED', params: { min: min(d.steadySec) } },
    ];
    if (d.warmupDropSec >= 60) {
      chips.push({
        key: 'ANALYSIS.ENDURANCE.METHOD_WARMUP',
        params: { min: min(d.warmupDropSec) },
      });
    }
    if (d.cooldownDropSec >= 60) {
      chips.push({
        key: 'ANALYSIS.ENDURANCE.METHOD_COOLDOWN',
        params: { min: min(d.cooldownDropSec) },
      });
    }
    if (d.gradeAdjusted) chips.push({ key: 'ANALYSIS.ENDURANCE.METHOD_GRADE' });
    return chips;
  });

  /** Variability as shown: the index for rides, a percentage for runs. */
  readonly variability = computed(() => {
    const d = this.data();
    return d.usePower ? formatFixed(d.variability, 2) : `${Math.round(d.variability * 100)}`;
  });
}

function signed(v: number, unit: string, decimals = 0): string {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  if (r === 0) return `0${unit}`;
  return `${r > 0 ? '+' : '−'}${formatFixed(Math.abs(r), decimals)}${unit}`;
}
