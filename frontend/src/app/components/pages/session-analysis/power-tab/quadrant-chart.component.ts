import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { QUADRANT_REF_RPM, QuadrantAnalysis } from '../analysis/power';
import { niceTicks } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

const M = { top: 10, right: 10, bottom: 24, left: 44 };
/** m/s of pedal speed per rpm (172.5 mm cranks) — the x axis is shown as cadence. */
const CPV_PER_RPM = (0.1725 * 2 * Math.PI) / 60;

interface Quadrant {
  id: 'I' | 'II' | 'III' | 'IV';
  pct: number;
  labelKey: string;
  /** Corner the label sits in. */
  right: boolean;
  top: boolean;
}

/**
 * Pedalling quadrants: every pedalling second as cadence against effective pedal force, split
 * at what FTP takes at 90 rpm. Labels name each quarter in plain words.
 */
@Component({
  selector: 'app-quadrant-chart',
  standalone: true,
  imports: [PercentTextPipe, TranslatePipe, AnalysisPanelComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.POWER.QUAD_TITLE' | translate"
      [subtitle]="'ANALYSIS.POWER.QUAD_SUBTITLE' | translate: { rpm: refRpm }"
    >
      <div #box class="box" [style.height.px]="height()">
        <canvas
          #cv
          role="img"
          [attr.aria-label]="'ANALYSIS.POWER.QUAD_ARIA' | translate: ariaParams()"
        ></canvas>
        @for (q of quadrants(); track q.id) {
          <span
            class="q-label"
            [class.right]="q.right"
            [class.top]="q.top"
            [style.top.px]="q.top ? m.top + 6 : null"
            [style.bottom.px]="q.top ? null : m.bottom + 6"
          >
            <strong>{{ q.pct | pct }}</strong>
            <span>{{ q.labelKey | translate }}</span>
          </span>
        }
      </div>
      <p class="hint">{{ 'ANALYSIS.POWER.QUAD_AXES' | translate }}</p>
    </app-analysis-panel>
  `,
  styleUrl: './power-charts.css',
  styles: `
    .q-label {
      position: absolute;
      left: 52px;
      display: flex;
      flex-direction: column;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--surface-color) 80%, transparent);
      font-size: var(--text-xs);
      line-height: 1.3;
      color: var(--text-muted);
      pointer-events: none;
    }
    .q-label.right {
      left: auto;
      right: 18px;
      text-align: right;
    }
    .q-label strong {
      font-size: var(--text-sm);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuadrantChartComponent {
  readonly data = input.required<QuadrantAnalysis>();

  readonly m = M;
  readonly refRpm = QUADRANT_REF_RPM;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 240 : 300));

  readonly quadrants = computed<Quadrant[]>(() => {
    const p = this.data().pct;
    return [
      { id: 'II', pct: p[1], labelKey: 'ANALYSIS.POWER.QUAD_II', right: false, top: true },
      { id: 'I', pct: p[0], labelKey: 'ANALYSIS.POWER.QUAD_I', right: true, top: true },
      { id: 'III', pct: p[2], labelKey: 'ANALYSIS.POWER.QUAD_III', right: false, top: false },
      { id: 'IV', pct: p[3], labelKey: 'ANALYSIS.POWER.QUAD_IV', right: true, top: false },
    ];
  });

  readonly ariaParams = computed(() => {
    const [q1, q2, q3, q4] = this.data().pct;
    return { q1, q2, q3, q4 };
  });

  constructor() {
    effect(() => this.draw());
  }

  private draw(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const w = this.width();
    const h = this.height();
    const d = this.data();
    if (!canvas || w < 50) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const css = getComputedStyle(canvas);
    const dotColor = css.getPropertyValue('--an-power').trim() || '#f59e0b';
    const grid = css.getPropertyValue('--overlay-10').trim() || 'rgba(128,128,128,.15)';
    const text = css.getPropertyValue('--text-dim').trim() || '#888';
    const ref = css.getPropertyValue('--text-muted').trim() || '#aaa';

    const rpmMin = 40;
    const rpmMax = Math.max(120, Math.ceil(d.maxCpv / CPV_PER_RPM / 10) * 10);
    const fMax = d.maxAepf;
    const plotW = w - M.left - M.right;
    const plotH = h - M.top - M.bottom;
    const x = (rpm: number) => M.left + ((rpm - rpmMin) / (rpmMax - rpmMin)) * plotW;
    const y = (f: number) => M.top + plotH - (f / fMax) * plotH;

    ctx.font = `11px ${css.fontFamily}`;
    ctx.lineWidth = 1;
    ctx.strokeStyle = grid;
    ctx.fillStyle = text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const f of niceTicks(0, fMax, 4)) {
      if (f <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(M.left, Math.round(y(f)) + 0.5);
      ctx.lineTo(w - M.right, Math.round(y(f)) + 0.5);
      ctx.stroke();
      ctx.fillText(`${f} N`, M.left - 8, y(f));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let rpm = Math.ceil(rpmMin / 20) * 20; rpm <= rpmMax; rpm += 20) {
      ctx.fillText(`${rpm}`, x(rpm), h - M.bottom + 16);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(M.left, M.top, plotW, plotH);
    ctx.clip();
    ctx.fillStyle = dotColor;
    ctx.globalAlpha = d.points.length > 1500 ? 0.22 : 0.35;
    for (let i = 0; i < d.points.length; i += 2) {
      const px = x(d.points[i] / CPV_PER_RPM);
      const py = y(d.points[i + 1]);
      ctx.fillRect(px - 1.25, py - 1.25, 2.5, 2.5);
    }
    ctx.restore();

    // Reference cross: FTP at the reference cadence.
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = ref;
    ctx.beginPath();
    const rx = Math.round(x(QUADRANT_REF_RPM)) + 0.5;
    const ry = Math.round(y(d.aepfRef)) + 0.5;
    ctx.moveTo(rx, M.top);
    ctx.lineTo(rx, M.top + plotH);
    ctx.moveTo(M.left, ry);
    ctx.lineTo(w - M.right, ry);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
