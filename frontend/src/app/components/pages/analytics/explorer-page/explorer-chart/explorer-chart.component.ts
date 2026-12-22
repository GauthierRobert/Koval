import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ExplorerChartType } from '../../../../../services/performance-analytics.service';
import { isTouchScreen } from '../../../../../utils/pointer.util';
import { PLOT_H, PlotGeometry } from '../explorer-geometry';

/**
 * Draws one explorer chart from its precomputed geometry: dots (trend, scatter), the rolling
 * average and fitted line, or histogram bars. Pointing reads the nearest session or bar under
 * the chart; a click or tap keeps it there, with a link to open the session.
 */
@Component({
  selector: 'app-explorer-chart',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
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
  readonly yLabel = input('');
  readonly xLabel = input('');
  readonly ariaLabel = input('');

  readonly hintKey = computed(() => {
    const what = this.type() === 'DISTRIBUTION' ? 'RANGE' : 'SESSION';
    return `EXPLORER.${isTouchScreen() ? 'TAP' : 'POINT'}_${what}`;
  });

  readonly viewBox = `0 0 1000 ${PLOT_H}`;

  /** Index of the dot or bar under the mouse, and of the one kept by a click; reset with the data. */
  readonly hovered = linkedSignal<PlotGeometry, number | null>({
    source: this.geometry,
    computation: () => null,
  });
  readonly kept = linkedSignal<PlotGeometry, number | null>({
    source: this.geometry,
    computation: () => null,
  });

  readonly current = computed(() => {
    const index = this.hovered() ?? this.kept();
    if (index === null) return null;
    const { dots, bars } = this.geometry();
    const dot = dots[index];
    if (dot) return { index, title: dot.title, sessionId: dot.id, count: null };
    const bar = bars[index];
    return bar ? { index, title: bar.title, sessionId: null, count: bar.count } : null;
  });

  onMove(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.hovered.set(this.nearest(event));
  }

  onClick(event: MouseEvent): void {
    this.kept.set(this.nearest(event));
  }

  /** Arrow keys walk through the sessions or bars in order. */
  step(event: Event, by: number): void {
    event.preventDefault();
    const count = this.geometry().dots.length || this.geometry().bars.length;
    if (!count) return;
    const from = this.kept() ?? (by > 0 ? -1 : count);
    this.kept.set(Math.min(count - 1, Math.max(0, from + by)));
  }

  private nearest(event: MouseEvent): number | null {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!rect.width) return null;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const { dots, bars } = this.geometry();
    if (bars.length) return Math.min(bars.length - 1, Math.floor((x / rect.width) * bars.length));
    let best: number | null = null;
    let bestDistance = Infinity;
    dots.forEach((dot, i) => {
      const distance = Math.hypot(
        (dot.left / 100) * rect.width - x,
        (dot.top / 100) * rect.height - y,
      );
      if (distance < bestDistance) [best, bestDistance] = [i, distance];
    });
    return best;
  }
}
