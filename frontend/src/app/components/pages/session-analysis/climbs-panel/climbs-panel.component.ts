import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { Climb } from '../analysis/climbs';
import { formatElapsed, niceTicks } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { formatFixed } from '../../../shared/format/format.utils';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

const M = { top: 22, right: 8, bottom: 24, left: 40 };

interface ProfileGeo {
  w: number;
  base: number;
  line: string;
  area: string;
  climbs: { climb: Climb; d: string; x: number; y: number }[];
  yTicks: { v: number; y: number }[];
  xTicks: { v: number; x: number }[];
}

/**
 * Terrain: the elevation profile over distance with each detected climb shaded and tagged,
 * then the climbs as a list. Picking one (in either place) shows it on the timeline.
 */
@Component({
  selector: 'app-climbs-panel',
  standalone: true,
  imports: [DecimalPipe, PercentTextPipe, TranslatePipe, AnalysisPanelComponent],
  templateUrl: './climbs-panel.component.html',
  styleUrl: './climbs-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClimbsPanelComponent {
  readonly records = input.required<FitRecord[]>();
  readonly climbs = input.required<Climb[]>();
  readonly sport = input<string>('CYCLING');
  readonly activeKey = input<string | null>(null);
  readonly pinned = output<Climb>();

  readonly m = M;
  readonly formatElapsed = formatElapsed;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 150 : 190));
  readonly hovered = signal<number | null>(null);

  readonly totals = computed(() => {
    const list = this.climbs();
    return {
      gain: Math.round(list.reduce((s, c) => s + c.gainM, 0)),
      km: formatFixed(list.reduce((s, c) => s + c.distanceM, 0) / 1000, 1),
    };
  });

  readonly geo = computed<ProfileGeo | null>(() => {
    const recs = this.records();
    const w = this.width();
    if (w < 50 || recs.length < 2) return null;
    const d0 = recs[0].distance || 0;
    const dist = recs.map((r) => ((r.distance || 0) - d0) / 1000);
    const total = dist[dist.length - 1];
    if (!(total > 0)) return null;
    const base = this.height() - M.bottom;
    const plotW = w - M.left - M.right;
    const cols = Math.max(2, Math.min(plotW, 600));

    // Mean elevation per column (gaps carried over).
    const sums = new Float64Array(cols);
    const counts = new Uint32Array(cols);
    for (let i = 0; i < recs.length; i++) {
      const e = recs[i].elevation;
      if (e == null) continue;
      const c = Math.min(cols - 1, Math.floor((dist[i] / total) * cols));
      sums[c] += e;
      counts[c]++;
    }
    const elev: number[] = [];
    let last = NaN;
    for (let c = 0; c < cols; c++) {
      if (counts[c]) last = sums[c] / counts[c];
      elev.push(last);
    }
    const first = elev.find((v) => !Number.isNaN(v));
    if (first == null) return null;
    for (let c = 0; c < cols && Number.isNaN(elev[c]); c++) elev[c] = first;

    let lo = Math.min(...elev);
    let hi = Math.max(...elev);
    const pad = Math.max(10, (hi - lo) * 0.1);
    lo = Math.floor((lo - pad) / 10) * 10;
    hi = hi + pad;
    const x = (km: number) => M.left + (km / total) * plotW;
    const xc = (c: number) => M.left + ((c + 0.5) / cols) * plotW;
    const y = (e: number) => base - ((e - lo) / (hi - lo)) * (base - M.top);
    const pathOf = (from: number, to: number) =>
      elev
        .slice(from, to + 1)
        .map((e, k) => `${k ? 'L' : 'M'}${xc(from + k).toFixed(1)},${y(e).toFixed(1)}`)
        .join('');
    const fill = (from: number, to: number) =>
      `${pathOf(from, to)}L${xc(to).toFixed(1)},${base}L${xc(from).toFixed(1)},${base}Z`;
    const col = (km: number) => Math.min(cols - 1, Math.max(0, Math.floor((km / total) * cols)));

    return {
      w,
      base,
      line: pathOf(0, cols - 1),
      area: fill(0, cols - 1),
      climbs: this.climbs().map((climb) => {
        const a = col(dist[climb.startIdx]);
        const b = Math.max(a + 1, col(dist[climb.endIdx]));
        return {
          climb,
          d: fill(a, b),
          x: (xc(a) + xc(b)) / 2,
          y: y(Math.max(...elev.slice(a, b + 1))),
        };
      }),
      yTicks: niceTicks(lo, hi, 3)
        .filter((v) => v > lo)
        .map((v) => ({ v, y: y(v) })),
      xTicks: niceTicks(0, total, Math.max(2, Math.floor(plotW / 80)))
        .filter((v) => v > 0 && v < total)
        .map((v) => ({ v, x: x(v) })),
    };
  });

  key(c: Climb): string {
    return `climb-${c.index}`;
  }
}
