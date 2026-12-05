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
import { DecouplingAnalysis, DriftPoint, HILLY_CLIMB_PER_KM } from '../analysis/decoupling';
import { formatElapsed, formatPaceValue } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { DRIFT_MARGIN, driftGeometry } from './drift-chart.geometry';

let nextId = 0;

/**
 * Cardiac drift: heart rate and output (power, or pace for runs) across the steady part. Each
 * line is drawn relative to its own first-half average, so they meet on the reference line and
 * the shaded gap between them is the drift; the axes read in bpm and W or min/km. Runs show the
 * terrain behind, since speed is not grade-adjusted and follows the slopes.
 */
@Component({
  selector: 'app-drift-chart',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="drift-head">
      <h4 class="chart-title">{{ 'ANALYSIS.ENDURANCE.DRIFT_TITLE' | translate }}</h4>
      <ul class="legend">
        <li><span class="sw sw-hr"></span>{{ 'ANALYSIS.ENDURANCE.LEGEND_HR' | translate }}</li>
        <li>
          <span class="sw sw-out"></span>
          {{
            (data().usePower ? 'ANALYSIS.ENDURANCE.LEGEND_POWER' : 'ANALYSIS.ENDURANCE.LEGEND_PACE')
              | translate
          }}
        </li>
        <li><span class="sw sw-gap"></span>{{ 'ANALYSIS.ENDURANCE.LEGEND_GAP' | translate }}</li>
        @if (geo()?.terrain) {
          <li>
            <span class="sw sw-terrain"></span>{{ 'ANALYSIS.ENDURANCE.LEGEND_TERRAIN' | translate }}
          </li>
        }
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
          @if (g.terrain) {
            <path class="terrain" [attr.d]="g.terrain" />
          }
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
          @for (t of g.hrTicks; track t.label) {
            <line
              class="grid"
              [attr.x1]="m.left"
              [attr.x2]="g.w - m.right"
              [attr.y1]="t.y"
              [attr.y2]="t.y"
            />
            <text
              class="tick axis-hr"
              [attr.x]="m.left - 6"
              [attr.y]="t.y"
              text-anchor="end"
              dominant-baseline="middle"
            >
              {{ t.label }}
            </text>
          }
          @for (t of g.outTicks; track t.label) {
            <text
              class="tick axis-out"
              [attr.x]="g.w - m.right + 6"
              [attr.y]="t.y"
              dominant-baseline="middle"
            >
              {{ t.label }}
            </text>
          }
          <text class="unit axis-hr" [attr.x]="m.left - 6" y="10" text-anchor="end">bpm</text>
          <text class="unit axis-out" [attr.x]="g.w - m.right + 6" y="10">
            {{ data().usePower ? 'W' : '/km' }}
          </text>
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
            <span class="tip-row"><span class="sw sw-hr"></span>{{ h.hr }} bpm</span>
            <span class="tip-row"><span class="sw sw-out"></span>{{ h.output }}</span>
            <span class="tip-sub">
              {{
                (data().usePower
                  ? 'ANALYSIS.ENDURANCE.TIP_GAP_POWER'
                  : 'ANALYSIS.ENDURANCE.TIP_GAP_PACE'
                ) | translate: { gap: h.gap }
              }}
            </span>
          </div>
        }
      }
    </div>
    @if (hillyClimb(); as climb) {
      <p class="terrain-note" role="note">
        {{ 'ANALYSIS.ENDURANCE.HILLY_NOTE' | translate: { climb: climb } }}
      </p>
    }
    <p class="hint">
      {{
        (data().usePower
          ? 'ANALYSIS.ENDURANCE.DRIFT_HINT_POWER'
          : 'ANALYSIS.ENDURANCE.DRIFT_HINT_PACE'
        ) | translate
      }}
    </p>
  `,
  styleUrls: ['../power-tab/power-charts.css', './drift-chart.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriftChartComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly m = DRIFT_MARGIN;
  readonly clipId = `drift-clip-${nextId++}`;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 200 : 240));
  /** Index of the hovered point. */
  readonly hover = signal<number | null>(null);

  readonly geo = computed(() => driftGeometry(this.data(), this.width(), this.height()));

  /** Climbing per km when the run is hilly enough to blur the drift, else null. */
  readonly hillyClimb = computed(() => {
    const c = this.data().climbPerKm;
    return c != null && c > HILLY_CLIMB_PER_KM ? Math.round(c) : null;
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
