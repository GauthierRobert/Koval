import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MetricKey } from '../analysis/series';
import { BaseFrame, drawBase, drawOverlay, OverlayFrame, prepareCanvas } from './chart-renderer';
import { ChartPointer, PointerCallbacks } from './chart-pointer';

/** A lane name drawn over the plot, at its lane's top edge. */
export interface PlotLabel {
  key: MetricKey;
  /** i18n key of the metric name. */
  labelKey: string;
  top: number;
  left: number;
}

/** What the plot is to a keyboard or screen reader: a slider over the records. */
export interface PlotReader {
  label: string;
  /** Which keys do what. */
  keys?: string;
  last: number;
  index: number | null;
  /** The values at the index, or the whole chart in a sentence. */
  spoken: string;
}

/**
 * One plot area of the session timeline: a base canvas (series, grid, axis) and an overlay
 * canvas (cursor, selection), plus the pointer gestures. The timeline is split into two of
 * them — the pinned primary lane and the lanes under it — that share the parent's x window,
 * cursor and selection, so this component only draws the frames it is given and reports
 * gestures back through {@link pointer}.
 */
@Component({
  selector: 'app-chart-plot',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div
      #plot
      class="plot"
      [style.height.px]="height()"
      [attr.tabindex]="reader() ? 0 : null"
      [attr.role]="reader() ? 'slider' : null"
      [attr.aria-hidden]="reader() ? null : 'true'"
      [attr.aria-label]="reader()?.label"
      [attr.aria-description]="reader()?.keys"
      [attr.aria-valuemin]="reader() ? 0 : null"
      [attr.aria-valuemax]="reader()?.last"
      [attr.aria-valuenow]="reader() ? (reader()?.index ?? 0) : null"
      [attr.aria-valuetext]="reader()?.spoken"
      (keydown)="keyed.emit($event)"
    >
      <canvas #base class="layer" aria-hidden="true"></canvas>
      <canvas #overlay class="layer" aria-hidden="true"></canvas>
      @for (l of labels(); track l.key) {
        <span
          class="lane-label"
          [style.top.px]="l.top"
          [style.left.px]="l.left"
          [attr.data-metric]="l.key"
        >
          {{ l.labelKey | translate }}
        </span>
      }
    </div>
  `,
  styleUrl: './chart-plot.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartPlotComponent {
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly base = input.required<BaseFrame | null>();
  readonly overlay = input.required<OverlayFrame | null>();
  readonly labels = input<PlotLabel[]>([]);
  /** On the plot the keyboard uses: the other one follows it, and is hidden from screen readers. */
  readonly reader = input<PlotReader | null>(null);
  /** Gesture handlers, in plot-relative pixels (owned by the parent chart). */
  readonly pointer = input.required<PointerCallbacks>();

  readonly keyed = output<KeyboardEvent>();

  private readonly plotRef = viewChild.required<ElementRef<HTMLDivElement>>('plot');
  private readonly baseRef = viewChild.required<ElementRef<HTMLCanvasElement>>('base');
  private readonly overlayRef = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const cb = () => this.pointer();
      const pointer = new ChartPointer(this.plotRef().nativeElement, {
        hover: (x) => cb().hover(x),
        select: (a, b, done) => cb().select(a, b, done),
        tap: (x) => cb().tap(x),
        zoom: (x, f) => cb().zoom(x, f),
        pan: (dx) => cb().pan(dx),
        reset: () => cb().reset(),
      });
      destroyRef.onDestroy(() => pointer.destroy());
    });

    effect(() => {
      const frame = this.base();
      const w = this.width();
      if (!frame || w === 0) return;
      drawBase(prepareCanvas(this.baseRef().nativeElement, w, this.height()), frame);
    });

    effect(() => {
      const frame = this.overlay();
      const w = this.width();
      if (!frame || w === 0) return;
      drawOverlay(prepareCanvas(this.overlayRef().nativeElement, w, this.height()), frame);
    });
  }
}
