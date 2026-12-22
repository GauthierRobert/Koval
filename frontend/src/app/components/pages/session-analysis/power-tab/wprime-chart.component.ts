import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { WPrimeBalance } from '../analysis/power';
import { formatElapsed, lowerBound, timeTicks } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { ChartReaderComponent } from '../../../shared/chart-reader/chart-reader.component';
import { formatFixed } from '../../../shared/format/format.utils';
import { PercentTextPipe } from '../../../../utils/percent.pipe';
import { formatPercent } from '../../../../utils/percent.util';
import { formatEffortDuration } from '../../../../utils/effort-duration.util';

const M = { top: 10, right: 10, bottom: 24, left: 40 };
const KEY_STEP_SEC = 60;
const PCT_TICKS = [0, 25, 50, 75, 100];

/**
 * W′ balance across the ride: how much of the anaerobic reserve was left at each moment.
 * One column per pixel keeps the lowest value so short, deep efforts still show.
 */
@Component({
  selector: 'app-wprime-chart',
  standalone: true,
  imports: [
    ChartReaderComponent,
    DecimalPipe,
    PercentTextPipe,
    TranslatePipe,
    AnalysisPanelComponent,
  ],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.POWER.WPRIME_TITLE' | translate"
      [subtitle]="'ANALYSIS.POWER.WPRIME_SUBTITLE' | translate"
    >
      <dl class="stats">
        <div class="stat">
          <dt>{{ 'ANALYSIS.POWER.WPRIME_LOWEST' | translate }}</dt>
          <dd>{{ data().minPct | pct }}</dd>
        </div>
        <div class="stat">
          <dt>{{ 'ANALYSIS.POWER.WPRIME_MATCHES' | translate }}</dt>
          <dd>{{ data().matches }}</dd>
        </div>
        <div class="stat">
          <dt>{{ 'ANALYSIS.POWER.WPRIME_ABOVE_CP' | translate }}</dt>
          <dd>{{ formatElapsed(data().secondsAboveCp) }}</dd>
        </div>
      </dl>
      <div #box class="box" [style.height.px]="height()">
        @if (geo(); as g) {
          <svg
            [attr.width]="g.w"
            [attr.height]="height()"
            aria-hidden="true"
            (pointermove)="onMove($event)"
            (pointerleave)="hover.set(null)"
          >
            <defs>
              <linearGradient id="wp-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stop-color="var(--an-power)" stop-opacity="0.22" />
                <stop offset="1" stop-color="var(--an-power)" stop-opacity="0.02" />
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
                {{ t.v | pct }}
              </text>
            }
            @for (t of g.xTicks; track t.v) {
              <text class="tick" [attr.x]="t.x" [attr.y]="g.base + 16" text-anchor="middle">
                {{ t.label }}
              </text>
            }
            <path [attr.d]="g.area" fill="url(#wp-fill)" />
            <path class="line" [attr.d]="g.line" />
            <circle class="marker" [attr.cx]="g.minX" [attr.cy]="g.minY" r="4" />
            @if (hoverGeo(); as h) {
              <line
                class="cross"
                [attr.x1]="h.x"
                [attr.x2]="h.x"
                [attr.y1]="m.top"
                [attr.y2]="g.base"
              />
              <circle class="dot" [attr.cx]="h.x" [attr.cy]="h.y" r="4" />
            }
          </svg>
          <app-chart-reader
            [label]="'ANALYSIS.POWER.WPRIME_TITLE' | translate"
            [summary]="'ANALYSIS.POWER.WPRIME_ARIA' | translate: { pct: data().minPct }"
            [count]="steps()"
            [index]="stepAt()"
            [reading]="reading()"
            (indexChange)="hover.set($event === null ? null : indexOfStep($event))"
          />
          @if (hoverGeo(); as h) {
            <div
              class="tip"
              aria-hidden="true"
              [style.left.px]="h.x"
              [class.flip]="h.x > g.w * 0.66"
            >
              <span class="tip-time">{{ h.time }}</span>
              <span class="tip-value">{{ h.pct | pct }}</span>
              <span class="tip-sub">{{ h.kj }} kJ</span>
            </div>
          }
        }
      </div>
      <p class="source">
        {{
          'ANALYSIS.POWER.WPRIME_SOURCE'
            | translate
              : {
                  cp: data().cp,
                  cpSource:
                    (data().cpSource === 'cp' ? 'ANALYSIS.POWER.SRC_CP' : 'ANALYSIS.POWER.SRC_FTP')
                    | translate,
                  wp: (data().wPrime / 1000 | number: '1.1-1'),
                  wpSource:
                    (data().wPrimeSource === 'user'
                      ? 'ANALYSIS.POWER.SRC_PROFILE'
                      : 'ANALYSIS.POWER.SRC_DEFAULT'
                    ) | translate,
                }
        }}
      </p>
    </app-analysis-panel>
  `,
  styleUrl: './power-charts.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WPrimeChartComponent {
  readonly data = input.required<WPrimeBalance>();

  readonly m = M;
  readonly formatElapsed = formatElapsed;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 160 : 200));
  readonly hover = signal<number | null>(null);

  readonly geo = computed(() => {
    const d = this.data();
    const w = this.width();
    const n = d.t.length;
    if (w < 50 || n < 2) return null;
    const base = this.height() - M.bottom;
    const t0 = d.t[0];
    const t1 = d.t[n - 1];
    const plotW = w - M.left - M.right;
    const x = (sec: number) => M.left + ((sec - t0) / (t1 - t0 || 1)) * plotW;
    const y = (j: number) => base - (Math.max(0, j) / d.wPrime) * (base - M.top);

    // Lowest value per pixel column: dips never vanish when the ride is long.
    const cols = Math.max(2, Math.round(plotW));
    const parts: string[] = [];
    let j = 0;
    for (let c = 0; c < cols; c++) {
      const end = t0 + ((c + 1) / cols) * (t1 - t0);
      let lo = Infinity;
      while (j < n && d.t[j] <= end) lo = Math.min(lo, d.balance[j++]);
      if (lo === Infinity) continue;
      parts.push(`${parts.length ? 'L' : 'M'}${(M.left + c + 0.5).toFixed(1)},${y(lo).toFixed(1)}`);
    }
    const line = parts.join('');
    const area = `${line}L${(M.left + plotW).toFixed(1)},${base}L${M.left},${base}Z`;
    return {
      w,
      base,
      x,
      y,
      line,
      area,
      minX: x(d.minAtSec),
      minY: y(d.minJ),
      yTicks: PCT_TICKS.map((v) => ({ v, y: y((v / 100) * d.wPrime) })),
      xTicks: timeTicks(t0, t1, plotW, 72).map((v) => ({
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
    const d = this.data();
    const j = d.balance[i];
    return {
      x: g.x(d.t[i]),
      y: g.y(j),
      time: formatElapsed(d.t[i]),
      pct: Math.round((Math.max(0, j) / d.wPrime) * 100),
      kj: formatFixed(j / 1000, 1),
    };
  });

  /** The arrows go minute by minute: a point per second would take an hour to walk through. */
  readonly steps = computed(() => {
    const { t } = this.data();
    return t.length ? Math.floor((t[t.length - 1] - t[0]) / KEY_STEP_SEC) + 1 : 0;
  });
  readonly stepAt = computed(() => {
    const i = this.hover();
    const { t } = this.data();
    return i === null ? null : Math.round((t[i] - t[0]) / KEY_STEP_SEC);
  });
  readonly reading = computed(() => {
    const h = this.hoverGeo();
    return h && `${h.time}: ${formatPercent(h.pct)}, ${h.kj} kJ`;
  });

  indexOfStep(step: number): number {
    const { t } = this.data();
    return Math.min(t.length - 1, lowerBound(t, t[0] + step * KEY_STEP_SEC));
  }

  onMove(e: PointerEvent): void {
    const g = this.geo();
    if (!g) return;
    const d = this.data();
    const n = d.t.length;
    const ratio = (e.offsetX - M.left) / (g.w - M.left - M.right);
    const sec = d.t[0] + Math.min(1, Math.max(0, ratio)) * (d.t[n - 1] - d.t[0]);
    this.hover.set(Math.min(n - 1, lowerBound(d.t, sec)));
  }
}
