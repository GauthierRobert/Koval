import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { DecouplingAnalysis, DecouplingHalf } from '../analysis/decoupling';
import { formatAxisTime, formatPaceValue, niceTicks } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';

const M = { top: 10, right: 10, bottom: 24, left: 44 };

/**
 * Aerobic decoupling: did the same heart rate buy less output as the session went on?
 * Shows the verdict, the two halves side by side and the efficiency drift over time.
 */
@Component({
  selector: 'app-decoupling-panel',
  standalone: true,
  imports: [TranslatePipe, AnalysisPanelComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.ENDURANCE.DECOUPLING_TITLE' | translate"
      [subtitle]="
        (data().usePower
          ? 'ANALYSIS.ENDURANCE.DECOUPLING_SUB_POWER'
          : 'ANALYSIS.ENDURANCE.DECOUPLING_SUB_PACE'
        ) | translate
      "
    >
      <div class="verdict">
        <span class="big"
          >{{ data().pct > 0 ? '+' : '' }}{{ data().pct.toFixed(1) }}<small>%</small></span
        >
        <span class="level" [attr.data-level]="data().level">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            @if (data().level === 'good') {
              <path d="M3.5 8.5l3 3 6-7" />
            } @else {
              <path d="M8 3.5v5.5M8 12v.5" />
            }
          </svg>
          {{ 'ANALYSIS.ENDURANCE.LEVEL_' + data().level.toUpperCase() | translate }}
        </span>
      </div>
      <p class="explain">
        {{ 'ANALYSIS.ENDURANCE.LEVEL_' + data().level.toUpperCase() + '_DETAIL' | translate }}
      </p>

      <div class="halves" role="table" [attr.aria-label]="'ANALYSIS.ENDURANCE.HALVES' | translate">
        <div class="h-row head" role="row">
          <span role="columnheader"></span>
          <span role="columnheader">{{ 'ANALYSIS.ENDURANCE.FIRST_HALF' | translate }}</span>
          <span role="columnheader">{{ 'ANALYSIS.ENDURANCE.SECOND_HALF' | translate }}</span>
        </div>
        <div class="h-row" role="row">
          <span role="rowheader">{{
            (data().usePower ? 'ANALYSIS.HERO.NP' : 'ANALYSIS.METRIC_PACE') | translate
          }}</span>
          <span role="cell">{{ output(data().first) }}</span>
          <span role="cell">{{ output(data().second) }}</span>
        </div>
        <div class="h-row" role="row">
          <span role="rowheader">{{ 'ANALYSIS.HERO.AVG_HR' | translate }}</span>
          <span role="cell">{{ round(data().first.hr) }} bpm</span>
          <span role="cell">{{ round(data().second.hr) }} bpm</span>
        </div>
      </div>

      @if (data().points.length > 2) {
        <h4 class="chart-title">{{ 'ANALYSIS.ENDURANCE.DRIFT_TITLE' | translate }}</h4>
        <div #box class="box">
          @if (geo(); as g) {
            <svg
              [attr.width]="g.w"
              [attr.height]="height"
              role="img"
              [attr.aria-label]="'ANALYSIS.ENDURANCE.DRIFT_TITLE' | translate"
            >
              <rect
                class="band"
                [attr.x]="m.left"
                [attr.width]="g.w - m.left - m.right"
                [attr.y]="g.bandTop"
                [attr.height]="g.bandH"
              />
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
                <text class="tick" [attr.x]="t.x" [attr.y]="height - 8" text-anchor="middle">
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
              <path class="drift" [attr.d]="g.line" />
              @for (p of g.dots; track p.x) {
                <circle class="drift-dot" [attr.cx]="p.x" [attr.cy]="p.y" r="3" />
              }
            </svg>
          }
        </div>
        <p class="hint">{{ 'ANALYSIS.ENDURANCE.DRIFT_HINT' | translate }}</p>
      }
    </app-analysis-panel>
  `,
  styleUrl: './endurance.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecouplingPanelComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly m = M;
  readonly round = Math.round;
  readonly height = 160;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());

  output(h: DecouplingHalf): string {
    if (this.data().usePower) return `${Math.round(h.output)} W`;
    return h.output > 0 ? `${formatPaceValue(1000 / h.output)} /km` : '—';
  }

  readonly geo = computed(() => {
    const pts = this.data().points;
    const w = this.width();
    if (w < 50 || pts.length < 2) return null;
    const base = this.height - M.bottom;
    const vals = pts.map((p) => p.relPct);
    const lo = Math.min(90, Math.floor(Math.min(...vals) - 2));
    const hi = Math.max(104, Math.ceil(Math.max(...vals) + 2));
    const s0 = pts[0].sec;
    const s1 = pts[pts.length - 1].sec;
    const x = (s: number) => M.left + ((s - s0) / (s1 - s0 || 1)) * (w - M.left - M.right);
    const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - M.top);
    const dots = pts.map((p) => ({ x: x(p.sec), y: y(p.relPct) }));
    return {
      w,
      ref: y(100),
      bandTop: y(Math.min(hi, 100)),
      bandH: y(95) - y(Math.min(hi, 100)),
      line: dots.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(''),
      dots,
      yTicks: [...new Set([...niceTicks(lo, hi, 3), 100])]
        .filter((v) => v > lo && v < hi)
        .map((v) => ({ v, y: y(v) })),
      xTicks: [s0, (s0 + s1) / 2, s1].map((v) => ({ v, x: x(v), label: formatAxisTime(v) })),
    };
  });
}
