import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';
import { VolumeEntry } from '../../../services/analytics.service';
import { PmcDataPoint } from '../../../services/metrics.service';
import { sportCanvasColor, sportColor } from '../../../utils/sport-color.util';
import { uiLocale } from '../../../utils/locale.util';
import {
  Point,
  SPORT_LABEL_KEYS,
  SportKey,
  SPORT_STACK,
  StackSegment,
  VolumeMetric,
  buildStacks,
  formatAxisValue,
  formatTooltipValue,
  VolumeSpan,
  fillPeriods,
  formatPeriodTick,
  getLast10Weeks,
  getTotalValue,
  niceMaxY,
  periodKey,
  roundRectPath,
  topRoundedBarPath,
  traceMonotone,
  weeklyFitness,
} from './volume-chart.utils';
import { themeChange$ } from '../../../utils/theme-change.util';

interface Layout {
  entries: VolumeEntry[];
  stacks: StackSegment[][];
  fitness: (number | null)[];
  slot: number;
  cssW: number;
  cssH: number;
}

/**
 * Training volume as bars stacked by sport, with an optional fitness (CTL) line: the last
 * 10 weeks, or the weeks or months of `span`. Shared by the dashboard, the Form page and the
 * coach performance tab.
 */
@Component({
  selector: 'app-volume-chart',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './volume-chart.component.html',
  styleUrl: './volume-chart.component.css',
})
export class VolumeChartComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() data: VolumeEntry[] = [];
  @Input() metric: VolumeMetric = 'time';
  /** PMC points; when given, the weekly fitness (CTL) is drawn over the bars. */
  @Input() fitness: PmcDataPoint[] | null = null;
  /** Range and grouping to draw; the last 10 weeks when left out. */
  @Input() span: VolumeSpan | null = null;

  /** Legend: swim, bike and run, and any other sport trained in the period. */
  sports = this.legend();

  @ViewChild('canvas') private canvasRef!: ElementRef<HTMLCanvasElement>;
  private readonly translate = inject(TranslateService);
  private ready = false;
  private ro: ResizeObserver | null = null;
  private hoverIdx: number | null = null;
  private layout: Layout | null = null;

  private readonly ML = 52;
  private readonly MT = 12;
  private readonly MB = 24;
  private get MR(): number {
    return this.fitness?.length ? 32 : 8;
  }

  private colors = {
    text: '#fff',
    muted: '#aaa',
    bg: '#111',
    fitness: '#38a9e8',
    font: 'sans-serif',
  };
  private sportColors: Record<string, string> = {};

  constructor() {
    // Canvas text is drawn imperatively, so redraw when the UI language or theme changes.
    merge(this.translate.onLangChange, themeChange$)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.ready && this.draw());
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.canvasRef.nativeElement);
    this.draw();
  }

  ngOnChanges(): void {
    this.sports = this.legend();
    if (this.ready) this.draw();
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
  }

  onPointer(clientX: number): void {
    this.setHover(this.hitTest(clientX));
  }

  onTouch(event: TouchEvent): void {
    if (event.touches.length === 1) this.onPointer(event.touches[0].clientX);
  }

  onLeave(): void {
    this.setHover(null);
  }

  private legend() {
    const trained = (sport: SportKey) => this.data?.some((e) => e.sportDurationSeconds?.[sport]);
    return SPORT_STACK.filter((sport, i) => i < 3 || trained(sport)).map((sport) => ({
      sport,
      labelKey: SPORT_LABEL_KEYS[sport],
      color: sportColor(sport),
    }));
  }

  private setHover(idx: number | null): void {
    if (idx !== this.hoverIdx) {
      this.hoverIdx = idx;
      this.draw();
    }
  }

  private hitTest(clientX: number): number | null {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || !this.layout) return null;
    const x = clientX - canvas.getBoundingClientRect().left - this.ML;
    const idx = Math.floor(x / this.layout.slot);
    return idx >= 0 && idx < this.layout.entries.length ? idx : null;
  }

  private readTheme(): void {
    const s = getComputedStyle(this.canvasRef.nativeElement);
    const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
    this.colors = {
      text: v('--text-color', '#ececf1'),
      bg: v('--surface-color', '#15151c'),
      muted: v('--text-muted', '#aaa'),
      fitness: v('--metric-fitness', '#38a9e8'),
      font: v('--font-body', 'sans-serif'),
    };
    for (const sport of SPORT_STACK) this.sportColors[sport] = sportCanvasColor(sport);
  }

  /** Theme text colour at `alpha` opacity (theme colours may be any CSS colour syntax). */
  private fg(ctx: CanvasRenderingContext2D, alpha: number): void {
    ctx.fillStyle = this.colors.text;
    ctx.strokeStyle = this.colors.text;
    ctx.globalAlpha = alpha;
  }

  private draw(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    this.readTheme();

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.offsetWidth;
    const cssH = canvas.offsetHeight;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    if (!this.data?.length) {
      this.layout = null;
      this.fg(ctx, 0.45);
      ctx.font = `12px ${this.colors.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.translate.instant('VOLUME_CHART.EMPTY'), cssW / 2, cssH / 2);
      return;
    }

    const entries = this.span ? fillPeriods(this.data, this.span) : getLast10Weeks(this.data);
    const stacks = buildStacks(entries, this.metric);
    const fitness = this.fitness?.length
      ? weeklyFitness(
          this.fitness,
          entries.map((e) => e.period),
        )
      : [];
    const slot = (cssW - this.ML - this.MR) / entries.length;
    this.layout = { entries, stacks, fitness, slot, cssW, cssH };

    const cH = cssH - this.MT - this.MB;
    const niceMax = niceMaxY(Math.max(...stacks.map((s) => s[s.length - 1].top), 0.1));
    const toY = (val: number) => this.MT + cH - (val / niceMax) * cH;

    if (this.hoverIdx !== null) {
      this.fg(ctx, 0.05);
      const inset = Math.min(2, slot * 0.1);
      const left = this.ML + this.hoverIdx * slot + inset;
      roundRectPath(ctx, left, this.MT, slot - inset * 2, cH, Math.min(8, slot / 3));
      ctx.fill();
    }
    this.drawGrid(ctx, niceMax, toY);
    this.drawBars(ctx, toY);
    this.drawFitness(ctx, cH);
    this.drawXLabels(ctx);
    if (this.hoverIdx !== null) this.drawTooltip(ctx, this.hoverIdx);
    ctx.globalAlpha = 1;
  }

  private drawGrid(ctx: CanvasRenderingContext2D, niceMax: number, toY: (v: number) => number) {
    const { cssW } = this.layout!;
    ctx.lineWidth = 1;
    ctx.font = `11px ${this.colors.font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let g = 0; g <= 4; g++) {
      const val = (niceMax / 4) * g;
      const y = Math.round(toY(val)) + 0.5;
      this.fg(ctx, g === 0 ? 0.18 : 0.07);
      ctx.beginPath();
      ctx.moveTo(this.ML, y);
      ctx.lineTo(cssW - this.MR, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = this.colors.muted;
      ctx.fillText(formatAxisValue(val, this.metric), this.ML - 8, y);
    }
  }

  private drawBars(ctx: CanvasRenderingContext2D, toY: (v: number) => number): void {
    const { entries, stacks, slot } = this.layout!;
    const now = new Date();
    const current = [periodKey(now, 'week'), periodKey(now, 'month')];
    const barW = Math.min(slot * 0.56, 34);
    stacks.forEach((stack, i) => {
      const x = this.ML + slot * i + (slot - barW) / 2;
      const visible = stack.filter((s) => s.val > 0);
      visible.forEach((seg, k) => {
        const yTop = toY(seg.top);
        const h = Math.max(toY(seg.bottom) - yTop - (k > 0 ? 1.5 : 0), 1);
        ctx.fillStyle = this.sportColors[seg.sport];
        // The current week or month is still in progress: draw it lighter.
        const running = current.includes(entries[i].period);
        ctx.globalAlpha = running ? 0.5 : this.hoverIdx === null || this.hoverIdx === i ? 0.9 : 0.6;
        if (k === visible.length - 1) topRoundedBarPath(ctx, x, yTop, barW, h, 4);
        else {
          ctx.beginPath();
          ctx.rect(x, yTop, barW, h);
        }
        ctx.fill();
      });
    });
  }

  private drawFitness(ctx: CanvasRenderingContext2D, cH: number): void {
    const { fitness, slot, cssW } = this.layout!;
    const values = fitness.filter((v): v is number => v !== null);
    if (values.length < 2) return;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(max - min, 5);
    // Own scale, kept in the upper part of the plot so the line reads above the bars.
    const toY = (v: number) => this.MT + cH * 0.08 + (1 - (v - min) / span) * cH * 0.55;
    const pts: Point[] = [];
    fitness.forEach((v, i) => v !== null && pts.push({ x: this.ML + slot * (i + 0.5), y: toY(v) }));

    ctx.globalAlpha = 1;
    ctx.fillStyle = this.colors.fitness;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    traceMonotone(ctx, pts);
    // A rim in the card's colour keeps the line apart from the bars it crosses.
    ctx.strokeStyle = this.colors.bg;
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = this.colors.fitness;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const end = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(end.x, end.y, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `11px ${this.colors.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(max)), cssW - this.MR + 6, toY(max));
    ctx.fillText(String(Math.round(min)), cssW - this.MR + 6, toY(min));
  }

  private drawXLabels(ctx: CanvasRenderingContext2D): void {
    const { entries, slot, cssW, cssH } = this.layout!;
    ctx.font = `11px ${this.colors.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const labels = entries.map((e) => this.periodTick(e.period));
    // As many labels as fit without touching, counted back from the latest period.
    const widest = Math.max(...labels.map((l) => ctx.measureText(l).width)) + 10;
    const every = Math.max(1, Math.ceil(widest / slot));
    labels.forEach((label, i) => {
      if ((labels.length - 1 - i) % every) return;
      ctx.globalAlpha = 1;
      ctx.fillStyle = i === this.hoverIdx ? this.colors.text : this.colors.muted;
      const half = ctx.measureText(label).width / 2;
      const x = Math.min(this.ML + slot * (i + 0.5), cssW - half);
      ctx.fillText(label, x, cssH - this.MB + 8);
    });
  }

  private drawTooltip(ctx: CanvasRenderingContext2D, i: number): void {
    const { entries, stacks, fitness, slot, cssW } = this.layout!;
    const lines: { label: string; value: string; color?: string }[] = [
      {
        label: this.tooltipTitle(entries[i].period),
        value: formatTooltipValue(getTotalValue(entries[i], this.metric), this.metric),
      },
      ...stacks[i]
        .filter((s) => s.val > 0)
        .reverse()
        .map((s) => ({
          label: this.translate.instant(SPORT_LABEL_KEYS[s.sport]),
          value: formatTooltipValue(s.val, this.metric),
          color: this.sportColors[s.sport],
        })),
    ];
    if (fitness[i] != null) {
      lines.push({
        label: this.translate.instant('VOLUME_CHART.FITNESS'),
        value: String(Math.round(fitness[i]!)),
        color: this.colors.fitness,
      });
    }

    const pad = 10;
    const lineH = 18;
    ctx.font = `600 11px ${this.colors.font}`;
    const textW = Math.max(...lines.map((l) => ctx.measureText(`${l.label}   ${l.value}`).width));
    const boxW = textW + pad * 2 + 14;
    const boxH = lines.length * lineH + pad * 2;
    const anchor = this.ML + slot * (i + 0.5);
    let tx = anchor + slot / 2 + 6;
    if (tx + boxW > cssW - 4) tx = Math.max(0, anchor - slot / 2 - boxW - 6);
    const ty = this.MT;

    ctx.globalAlpha = 0.96;
    ctx.fillStyle = this.colors.bg;
    roundRectPath(ctx, tx, ty, boxW, boxH, 10);
    ctx.fill();
    this.fg(ctx, 0.15);
    ctx.lineWidth = 1;
    ctx.stroke();

    lines.forEach((line, k) => {
      const cy = ty + pad + k * lineH + lineH / 2;
      if (line.color) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = line.color;
        ctx.beginPath();
        ctx.arc(tx + pad + 4, cy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      this.fg(ctx, line.color ? 0.75 : 0.95);
      ctx.font = `${line.color ? 400 : 600} 11px ${this.colors.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(line.label, tx + pad + (line.color ? 14 : 0), cy);
      ctx.textAlign = 'right';
      ctx.fillText(line.value, tx + boxW - pad, cy);
    });
  }

  private periodTick(period: string): string {
    return formatPeriodTick(period, uiLocale());
  }

  private tooltipTitle(period: string): string {
    const tick = this.periodTick(period);
    return period.includes('W')
      ? this.translate.instant('VOLUME_CHART.WEEK_OF', { date: tick })
      : `${tick} ${period.slice(0, 4)}`;
  }
}
