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
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { MmpPoint } from '../analysis/power';
import { niceTicks } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { ChartReaderComponent } from '../../../shared/chart-reader/chart-reader.component';
import { PercentTextPipe } from '../../../../utils/percent.pipe';
import { formatPercent } from '../../../../utils/percent.util';
import { formatEffortDuration } from '../../../../utils/effort-duration.util';

const M = { top: 12, right: 12, bottom: 26, left: 44 };
const X_TICKS = [5, 15, 60, 300, 1200, 3600, 7200, 14400];

/**
 * Mean-maximal power for this ride on a log-duration axis. Hover (or scrub) reads a duration;
 * clicking shows where that best effort happened on the timeline.
 */
@Component({
  selector: 'app-power-curve',
  standalone: true,
  imports: [ChartReaderComponent, PercentTextPipe, TranslatePipe, AnalysisPanelComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.POWER.CURVE_TITLE' | translate"
      [subtitle]="'ANALYSIS.POWER.CURVE_SUBTITLE' | translate"
    >
      <div #box class="box" [style.height.px]="height()">
        @if (geo(); as g) {
          <svg
            [attr.width]="g.w"
            [attr.height]="height()"
            aria-hidden="true"
            (pointermove)="onMove($event)"
            (pointerleave)="hover.set(null)"
            (click)="onClick()"
          >
            <defs>
              <linearGradient id="mmp-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stop-color="var(--an-power)" stop-opacity="0.28" />
                <stop offset="1" stop-color="var(--an-power)" stop-opacity="0" />
              </linearGradient>
            </defs>
            @for (t of g.yTicks; track t.v) {
              <line
                class="grid"
                [attr.x1]="m.left"
                [attr.x2]="g.w - m.right"
                [attr.y1]="t.y"
                [attr.y2]="t.y"
              />
              <text
                class="tick"
                [attr.x]="m.left - 8"
                [attr.y]="t.y"
                text-anchor="end"
                dominant-baseline="middle"
              >
                {{ t.v }}
              </text>
            }
            @for (t of g.xTicks; track t.v) {
              <line
                class="grid"
                [attr.x1]="t.x"
                [attr.x2]="t.x"
                [attr.y1]="m.top"
                [attr.y2]="g.base"
              />
              <text class="tick" [attr.x]="t.x" [attr.y]="g.base + 16" text-anchor="middle">
                {{ t.label }}
              </text>
            }
            <path class="area" [attr.d]="g.area" fill="url(#mmp-fill)" />
            <path class="line" [attr.d]="g.line" />
            @if (g.ftpY !== null) {
              <line
                class="ref"
                [attr.x1]="m.left"
                [attr.x2]="g.w - m.right"
                [attr.y1]="g.ftpY"
                [attr.y2]="g.ftpY"
              />
              <text
                class="ref-label"
                [attr.x]="g.w - m.right - 4"
                [attr.y]="g.ftpY - 5"
                text-anchor="end"
              >
                FTP {{ ftp() }}
              </text>
            }
            @if (hoverGeo(); as h) {
              <line
                class="cross"
                [attr.x1]="h.x"
                [attr.x2]="h.x"
                [attr.y1]="m.top"
                [attr.y2]="g.base"
              />
              <circle class="dot" [attr.cx]="h.x" [attr.cy]="h.y" r="4.5" />
            }
          </svg>
          <!-- Enter shows the effort on the timeline, as a click does. -->
          <app-chart-reader
            [label]="'ANALYSIS.POWER.CURVE_TITLE' | translate"
            [summary]="'ANALYSIS.POWER.CURVE_HINT' | translate"
            [count]="points().length"
            [index]="hover()"
            [reading]="reading()"
            (indexChange)="hover.set($event)"
            (keydown.enter)="onClick()"
            (blur)="hover.set(null)"
          />
          @if (hoverGeo(); as h) {
            <div
              class="tip"
              aria-hidden="true"
              [style.left.px]="h.x"
              [class.flip]="h.x > g.w * 0.66"
            >
              <span class="tip-time">{{ h.label }}</span>
              <span class="tip-value">{{ h.p.watts }} <small>W</small></span>
              @if (ftp()) {
                <span class="tip-sub">{{ h.pctFtp | pct }} FTP</span>
              }
            </div>
          }
        }
      </div>
      <p class="hint">{{ 'ANALYSIS.POWER.CURVE_HINT' | translate }}</p>
    </app-analysis-panel>
  `,
  styleUrl: './power-charts.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerCurveComponent {
  readonly points = input.required<MmpPoint[]>();
  readonly ftp = input<number | null>(null);
  readonly picked = output<MmpPoint>();

  readonly m = M;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 200 : 250));
  readonly hover = signal<number | null>(null);

  readonly geo = computed(() => {
    const pts = this.points();
    const w = this.width();
    if (!pts.length || w < 50) return null;
    const h = this.height();
    const base = h - M.bottom;
    const lo = Math.log(pts[0].sec);
    const hi = Math.log(Math.max(pts[pts.length - 1].sec, pts[0].sec + 1));
    const x = (sec: number) => M.left + ((Math.log(sec) - lo) / (hi - lo)) * (w - M.left - M.right);
    const ftp = this.ftp() ?? 0;
    const yMax = Math.max(pts[0].watts, ftp) * 1.08;
    const y = (v: number) => base - (v / yMax) * (base - M.top);
    const coords = pts.map((p) => [x(p.sec), y(p.watts)] as const);
    const line = coords
      .map(([cx, cy], i) => `${i ? 'L' : 'M'}${cx.toFixed(1)},${cy.toFixed(1)}`)
      .join('');
    const area = `${line}L${coords[coords.length - 1][0].toFixed(1)},${base}L${coords[0][0].toFixed(1)},${base}Z`;
    return {
      w,
      base,
      x,
      y,
      line,
      area,
      ftpY: ftp > 0 ? y(ftp) : null,
      yTicks: niceTicks(0, yMax, 4)
        .filter((v) => v > 0)
        .map((v) => ({ v, y: y(v) })),
      xTicks: X_TICKS.filter((s) => s >= pts[0].sec && s <= pts[pts.length - 1].sec).map((v) => ({
        v,
        x: x(v),
        label: formatEffortDuration(v),
      })),
    };
  });

  readonly hoverGeo = computed(() => {
    const i = this.hover();
    const g = this.geo();
    if (i == null || !g) return null;
    const p = this.points()[i];
    const ftp = this.ftp();
    return {
      p,
      x: g.x(p.sec),
      y: g.y(p.watts),
      label: formatEffortDuration(p.sec),
      pctFtp: ftp ? Math.round((p.watts / ftp) * 100) : null,
    };
  });

  onMove(e: PointerEvent): void {
    const g = this.geo();
    if (!g) return;
    const px = e.offsetX;
    let best = 0;
    let dist = Infinity;
    this.points().forEach((p, i) => {
      const d = Math.abs(g.x(p.sec) - px);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    this.hover.set(best);
  }

  readonly reading = computed(() => {
    const h = this.hoverGeo();
    if (!h) return null;
    const share = h.pctFtp ? `, ${formatPercent(h.pctFtp)} FTP` : '';
    return `${h.label}: ${h.p.watts} W${share}`;
  });

  onClick(): void {
    const i = this.hover();
    if (i != null) this.picked.emit(this.points()[i]);
  }
}
