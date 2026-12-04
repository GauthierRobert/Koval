import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { formatElapsed } from '../analysis/series';
import { IntervalRow } from '../analysis/intervals';
import { IndexRange } from './session-chart.component';

/** Lap / interval ribbon above the plot: one segment per lap, tap one to select it. */
@Component({
  selector: 'app-chart-ribbon',
  standalone: true,
  template: `
    @if (items().length > 0) {
      <div class="ribbon" [style.margin-left.px]="inset()" [style.margin-right.px]="6">
        @for (r of items(); track r.seg.key) {
          <button
            type="button"
            class="ribbon-seg"
            [class.active]="
              selection()?.startIdx === r.seg.startIdx && selection()?.endIdx === r.seg.endIdx
            "
            [style.left.%]="r.left"
            [style.width.%]="r.width"
            [style.--seg-color]="r.seg.zoneColor || null"
            [attr.aria-label]="r.seg.label + ' · ' + formatElapsed(r.seg.durationSec)"
            [title]="r.seg.label + ' · ' + formatElapsed(r.seg.durationSec)"
            (click)="picked.emit(r.seg)"
          ></button>
        }
      </div>
    }
  `,
  styleUrl: './chart-ribbon.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartRibbonComponent {
  readonly segments = input<IntervalRow[]>([]);
  readonly xs = input.required<Float64Array>();
  readonly window = input.required<[number, number]>();
  readonly selection = input<IndexRange | null>(null);
  /** Left gutter of the plot, px. */
  readonly inset = input(0);
  readonly picked = output<IntervalRow>();

  readonly formatElapsed = formatElapsed;

  /** Segments positioned in % of the plot width for the current window. */
  readonly items = computed(() => {
    const [x0, x1] = this.window();
    const xs = this.xs();
    const span = x1 - x0;
    return this.segments()
      .map((seg) => {
        const a = (xs[seg.startIdx] - x0) / span;
        const b = (xs[Math.min(seg.endIdx + 1, xs.length - 1)] - x0) / span;
        return { seg, left: Math.max(0, a) * 100, width: (Math.min(1, b) - Math.max(0, a)) * 100 };
      })
      .filter((r) => r.width > 0);
  });
}
