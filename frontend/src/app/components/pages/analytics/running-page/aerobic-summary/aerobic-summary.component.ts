import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AerobicTrend } from '../../../../../services/running-analytics.service';
import { decouplingLevel, exclusionCounts } from '../running.utils';
import { SignedPipe } from '../../../../shared/format/signed.pipe';
import { PercentTextPipe } from '../../../../../utils/percent.pipe';
import { percentSign } from '../../../../../utils/percent.util';

/** The aerobic trend in figures, and which runs were left out of it and why. */
@Component({
  selector: 'app-aerobic-summary',
  standalone: true,
  imports: [PercentTextPipe, DecimalPipe, SignedPipe, TranslatePipe],
  templateUrl: './aerobic-summary.component.html',
  styleUrl: './aerobic-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AerobicSummaryComponent {
  readonly percent = percentSign();
  readonly trend = input.required<AerobicTrend>();

  readonly view = computed(() => {
    const t = this.trend();
    const counted = t.runs.filter((r) => r.included).length;
    const decoupling = t.typicalDecouplingPct;
    return {
      fit: t.trend,
      counted,
      total: t.runs.length,
      decoupling,
      decouplingLevel: decoupling == null ? null : decouplingLevel(decoupling),
      excluded: exclusionCounts(t.runs),
      ceiling: t.heartRateCeiling,
    };
  });
}
