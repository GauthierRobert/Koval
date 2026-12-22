import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ComparisonAlignedBlock,
  ComparisonSessionEntry,
} from '../../../../services/session-comparison.service';
import { sessionIdentity } from '../comparison.utils';
import { averageIntervalDelta, buildIntervalRows } from '../comparison-blocks.utils';
import { ComparisonBarsComponent } from '../comparison-bars/comparison-bars.component';
import { formatPercent } from '../../../../utils/percent.util';

type IntervalFilter = 'work' | 'all';

interface IntervalSummary {
  letter: string;
  color: string;
  pct: number;
}

/**
 * Intervals tab: the reference's blocks matched in every other session (by label, then position),
 * one card per block with the sessions on a shared scale.
 */
@Component({
  selector: 'app-comparison-intervals',
  standalone: true,
  imports: [TranslatePipe, ComparisonBarsComponent],
  templateUrl: './comparison-intervals.component.html',
  styleUrl: './comparison-intervals.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonIntervalsComponent {
  readonly sessions = input.required<ComparisonSessionEntry[]>();
  readonly alignedBlocks = input.required<ComparisonAlignedBlock[]>();

  readonly filter = signal<IntervalFilter>('work');

  readonly rows = computed(() => buildIntervalRows(this.alignedBlocks(), this.sessions()));

  /** The work/all switch only makes sense when both kinds of blocks exist. */
  readonly canFilter = computed(() => {
    const rows = this.rows();
    return rows.some((r) => r.isWork) && rows.some((r) => !r.isWork);
  });

  readonly visibleRows = computed(() => {
    const rows = this.rows();
    return this.canFilter() && this.filter() === 'work' ? rows.filter((r) => r.isWork) : rows;
  });

  readonly metric = computed(() =>
    this.visibleRows().some((r) => r.metric === 'power') ? 'power' : 'hr',
  );

  readonly summary = computed<IntervalSummary[]>(() => {
    const rows = this.visibleRows();
    return this.sessions()
      .slice(1)
      .map((_, k) => ({ ...sessionIdentity(k + 1), pct: averageIntervalDelta(rows, k + 1) }))
      .filter((s): s is IntervalSummary => s.pct != null);
  });

  readonly referenceLetter = sessionIdentity(0).letter;

  setFilter(f: IntervalFilter): void {
    this.filter.set(f);
  }

  formatPct(pct: number): string {
    const sign = pct > 0 ? '+' : pct < 0 ? '−' : '±';
    return `${sign}${formatPercent(Math.abs(pct), 1)}`;
  }
}
