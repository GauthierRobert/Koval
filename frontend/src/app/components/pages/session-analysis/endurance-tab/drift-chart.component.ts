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
import { DecouplingAnalysis, DriftPoint } from '../analysis/decoupling';
import {
  formatAxisTime,
  formatElapsed,
  formatPaceValue,
  niceTicks,
  timeTicks,
} from '../analysis/series';
import { elementWidth } from '../analysis/use-width';

const M = { top: 22, right: 12, bottom: 24, left: 40 };
let nextId = 0;

/**
 * Cardiac drift: output and heart rate across the steady part, each relative to its own
 * first-half average. Both start near 100 %; when the heart rate climbs while the output holds,
 * the shaded gap between the two lines is the drift.
 */
@Component({
  selector: 'app-drift-chart',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="drift-head">
      <h4 class="chart-title">{{ 'ANALYSIS.ENDURANCE.DRIFT_TITLE' | translate }}</h4>
      <ul class="legend">
        <li>
          <span class="sw sw-out"></span>
          {{
            (data().usePower
              ? 'ANALYSIS.ENDURANCE.LEGEND_POWER'
              : 'ANALYSIS.ENDURANCE.LEGEND_SPEED'
            ) | translate
          }}
        </li>
        <li><span class="sw sw-hr"></span>{{ 'ANALYSIS.ENDURANCE.LEGEND_HR' | translate }}</li>
        <li><span class="sw sw-gap"></span>{{ 'ANALYSIS.ENDURANCE.LEGEND_GAP' | translate }}</li>
      </ul>
    </div>
    <div #box class="box" [style.height.px]="height()">
      @if (geo(); as g) {
        <svg
          [attr.width]="g.w"
          [attr.height]="height()"
          role="img"
          [attr.aria-label]="'ANALYSIS.ENDURANCE.DRIFT_ARIA' | translate: { pct: data().pct }"
          (pointermove)="onMove($event)"
          (pointerleave)="hover.set(null)"
        >
          <defs>
            <clipPath [attr.id]="clipId + '-up'"><path [attr.d]="g.clipUp" /></clipPath>
            <clipPath [attr.id]="clipId + '-down'"><path [attr.d]="g.clipDown" /></clipPath>
          </defs>
          @if (g.warmupW > 0) {
            <rect
              class="warmup"
              [attr.x]="m.left"
              [attr.y]="m.top"
              [attr.width]="g.warmupW"
              [attr.height]="g.base - m.top"
            />
            @if (g.warmupW >= 64) {
              <text class="zone-label" [attr.x]="m.left + 6" [attr.y]="m.top + 14">
                {{ 'ANALYSIS.ENDURANCE.WARMUP' | translate }}
              </text>
            }
          }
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
              {{ t.v }}%
            </text>
          }
          @for (t of g.xTicks; track t.v) {
            <text class="tick" [attr.x]="t.x" [attr.y]="g.base + 16" text-anchor="middle">
              {{ t.label }}
            </text>
          }
          <line
            class="ref"
            [attr.x1]="m.left"
            [attr.x2]="g.w - m.right"
            [attr.y1]="g.ref"
            [attr.y2]="g.ref"
          />
          <line
            class="split"
            [attr.x1]="g.splitX"
            [attr.x2]="g.splitX"
            [attr.y1]="m.top - 14"
            [attr.y2]="g.base"
          />
          <text class="zone-label" [attr.x]="g.splitX - 6" [attr.y]="m.top - 6" text-anchor="end">
            {{ 'ANALYSIS.ENDURANCE.FIRST_HALF' | translate }}
          </text>
          <text class="zone-label" [attr.x]="g.splitX + 6" [attr.y]="m.top - 6">
            {{ 'ANALYSIS.ENDURANCE.SECOND_HALF' | translate }}
          </text>

          <path class="gap-drift" [attr.d]="g.gap" [attr.clip-path]="'url(#' + clipId + '-up)'" />
          <path class="gap-gain" [attr.d]="g.gap" [attr.clip-path]="'url(#' + clipId + '-down)'" />
          <path class="out-line" [attr.d]="g.outLine" />
          <path class="hr-line" [attr.d]="g.hrLine" />

          @if (hoverGeo(); as h) {
            <line
              class="cross"
              [attr.x1]="h.x"
              [attr.x2]="h.x"
              [attr.y1]="m.top"
              [attr.y2]="g.base"
            />
            <circle class="dot out" [attr.cx]="h.x" [attr.cy]="h.yOut" r="4" />
            <circle class="dot hr" [attr.cx]="h.x" [attr.cy]="h.yHr" r="4" />
          }
        </svg>
        @if (hoverGeo(); as h) {
          <div class="tip" [style.left.px]="h.x" [class.flip]="h.x > g.w * 0.6">
            <span class="tip-time">{{ h.time }}</span>
            <span class="tip-row"><span class="sw sw-out"></span>{{ h.output }}</span>
            <span class="tip-row"><span class="sw sw-hr"></span>{{ h.hr }} bpm</span>
            <span class="tip-sub">
              {{ 'ANALYSIS.ENDURANCE.TIP_GAP' | translate: { gap: h.gap } }}
            </span>
          </div>
        }
      }
    </div>
    <p class="hint">
      {{
        (data().usePower
          ? 'ANALYSIS.ENDURANCE.DRIFT_HINT_POWER'
          : 'ANALYSIS.ENDURANCE.DRIFT_HINT_SPEED'
        ) | translate
      }}
    </p>
  `,
  styleUrls: ['../power-tab/power-charts.css', './drift-chart.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriftChartComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly m = M;
  readonly clipId = `drift-clip-${nextId++}`;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 190 : 230));
  /** Index of the hovered point. */
  readonly hover = signal<number | null>(null);

  readonly geo = computed(() => {
    const d = this.data();
    const pts = d.points;
    const w = this.width();
    if (w < 120 || pts.length < 2) return null;
    const base = this.height() - M.bottom;
    const plotW = w - M.left - M.right;
    const end = Math.max(d.endSec, pts[pts.length - 1].sec);

    const vals = pts.flatMap((p) => [p.outputPct, p.hrPct]);
    const lo = Math.min(92, Math.floor(Math.min(...vals) - 2));
    const hi = Math.max(108, Math.ceil(Math.max(...vals) + 2));
    const x = (sec: number) => M.left + (sec / (end || 1)) * plotW;
    const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - M.top);

    const out = pts.map((p) => [x(p.sec), y(p.outputPct)] as const);
    const hr = pts.map((p) => [x(p.sec), y(p.hrPct)] as const);
    const path = (xy: readonly (readonly [number, number])[]) =>
      xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
    const outLine = path(out);
    const x0 = out[0][0];
    const x1 = out[out.length - 1][0];
    const back = [...out].reverse().map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`);

    return {
      w,
      base,
      x,
      y,
      ref: y(100),
      warmupW: x(d.warmupSec) - M.left,
      splitX: x(d.splitSec),
      outLine,
      hrLine: path(hr),
      // Region between the two lines; clipped above the output line it is drift, below it gain.
      gap: `${path(hr)}${back.join('')}Z`,
      clipUp: `${outLine}L${x1},${M.top - 1}L${x0},${M.top - 1}Z`,
      clipDown: `${outLine}L${x1},${base}L${x0},${base}Z`,
      yTicks: [...new Set([...niceTicks(lo, hi, 4), 100])]
        .filter((v) => v > lo && v < hi)
        .map((v) => ({ v, y: y(v) })),
      xTicks: timeTicks(0, end, plotW, 64).map((v) => ({
        v,
        x: x(v),
        label: formatAxisTime(v),
      })),
    };
  });

  readonly hoverGeo = computed(() => {
    const i = this.hover();
    const g = this.geo();
    if (i == null || !g) return null;
    const p: DriftPoint | undefined = this.data().points[i];
    if (!p) return null;
    return {
      x: g.x(p.sec),
      yOut: g.y(p.outputPct),
      yHr: g.y(p.hrPct),
      time: formatElapsed(p.sec),
      output: this.data().usePower
        ? `${Math.round(p.output)} W`
        : `${formatPaceValue(1000 / p.output)} /km`,
      hr: Math.round(p.hr),
      gap: signedPct(p.hrPct - p.outputPct),
    };
  });

  onMove(e: PointerEvent): void {
    const g = this.geo();
    if (!g) return;
    const pts = this.data().points;
    let best = 0;
    for (let i = 1; i < pts.length; i++) {
      if (Math.abs(g.x(pts[i].sec) - e.offsetX) < Math.abs(g.x(pts[best].sec) - e.offsetX)) {
        best = i;
      }
    }
    this.hover.set(best);
  }
}

/** `+6%`, `−2%`, `0%`. */
function signedPct(v: number): string {
  const r = Math.round(v);
  if (r === 0) return '0%';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}%`;
}
