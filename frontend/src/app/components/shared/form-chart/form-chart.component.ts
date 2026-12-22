import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PmcDataPoint } from '../../../services/metrics.service';
import { uiLocale } from '../../../utils/locale.util';
import { isTouchScreen } from '../../../utils/pointer.util';
import { ChartMarker, placeMarkers } from './marker-lanes';
import { formatDayHeader } from '../../../utils/date.utils';
import { ChartReaderComponent } from '../chart-reader/chart-reader.component';
import { formatSigned } from '../format/format.utils';
import { SignedPipe } from '../format/signed.pipe';

const W = 1000;
const LINE_H = 260;
/** Height of one row of names above the plot. */
const LANE_H = 20;
const FORM_ZERO = 48;
const FORM_SCALE = 1.6;
const FORM_MIN = -38;
const FORM_MAX = 30;

const pct = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * 100 : 50);
const formY = (tsb: number) => FORM_ZERO - Math.min(FORM_MAX, Math.max(FORM_MIN, tsb)) * FORM_SCALE;

/**
 * Fitness and fatigue lines over the selected range, projected (dashed) past today, with the
 * daily form as bars on a second band marked with the form zones. Pointing, tapping or the arrow
 * keys read one day; race names sit in their own rows above the plot so they never overlap.
 */
@Component({
  selector: 'app-form-chart',
  standalone: true,
  imports: [ChartReaderComponent, DecimalPipe, SignedPipe, TranslatePipe],
  templateUrl: './form-chart.component.html',
  styleUrl: './form-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormChartComponent {
  private readonly translate = inject(TranslateService);

  readonly points = input.required<PmcDataPoint[]>();
  readonly markers = input<ChartMarker[]>([]);

  /** What to do to read a day: a finger taps, a mouse points. */
  readonly hintKey = isTouchScreen() ? 'FORM.TAP_HINT' : 'FORM.HOVER_HINT';

  readonly hover = signal<number | null>(null);

  readonly geometry = computed(() => {
    const pts = this.points();
    const n = pts.length;
    const x = (k: number) => (n > 1 ? (k / (n - 1)) * W : W / 2);
    const peak = Math.max(40, ...pts.map((p) => Math.max(p.ctl, p.atl)));
    // Room to the next 10, so a phone does not lose a quarter of the plot to an empty band.
    const yMax = Math.ceil((peak * 1.05) / 10) * 10;
    const y = (v: number) => LINE_H - 10 - (v / yMax) * (LINE_H - 20);
    const firstPredicted = pts.findIndex((p) => p.predicted);
    const today = firstPredicted < 0 ? n - 1 : firstPredicted - 1;
    const line = (key: 'ctl' | 'atl', from: number, to: number) =>
      pts
        .slice(from, to)
        .map((p, k) => `${k ? 'L' : 'M'}${x(k + from).toFixed(1)} ${y(p[key]).toFixed(1)}`)
        .join('');
    const bw = Math.max(1, (W / Math.max(n, 1)) * 0.62);
    const bars = (from: number, to: number) =>
      pts
        .slice(from, to)
        .map((p, k) => {
          const top = Math.min(formY(p.tsb), FORM_ZERO);
          const h = Math.abs(formY(p.tsb) - FORM_ZERO);
          return `M${(x(k + from) - bw / 2).toFixed(1)} ${top.toFixed(1)}h${bw.toFixed(1)}v${h.toFixed(1)}h-${bw.toFixed(1)}Z`;
        })
        .join('');
    const split = today < 0 ? 0 : today + 1;
    const step = yMax > 160 ? 50 : yMax > 80 ? 25 : 20;
    const gridValues = [1, 2, 3, 4, 5, 6].map((k) => k * step).filter((v) => v < yMax);
    return {
      ctlPast: line('ctl', 0, split),
      ctlFuture: today >= 0 ? line('ctl', today, n) : '',
      atlPast: line('atl', 0, split),
      atlFuture: today >= 0 ? line('atl', today, n) : '',
      formPast: bars(0, split),
      formFuture: bars(split, n),
      grid: gridValues.map((v) => ({ value: v, y: y(v), share: y(v) / LINE_H })),
      futureX: today >= 0 && today < n - 1 ? x(today) : null,
      todayIndex: today >= 0 && today < n - 1 ? today : null,
      bands: {
        fresh: { y: formY(25), h: formY(5) - formY(25) },
        productive: { y: formY(-10), h: formY(-30) - formY(-10) },
        overreaching: { y: formY(-30), h: 110 - formY(-30) },
        zero: FORM_ZERO,
      },
      ticks: this.ticks(pts),
    };
  });

  private readonly plot = viewChild.required<ElementRef<HTMLElement>>('plot');
  private readonly plotWidth = signal(0);

  /** "Today" and the races, each with a row of its own above the lines. */
  readonly markerViews = computed(() => {
    const n = this.points().length;
    const today = this.geometry().todayIndex;
    const markers = this.markers().map((m) => ({ ...m, today: false }));
    if (today !== null) {
      markers.push({ index: today, label: this.translate.instant('FORM.TODAY'), today: true });
    }
    return placeMarkers(
      markers.map((m) => ({ ...m, pct: pct(m.index, n) })),
      this.plotWidth() || 800,
    ).map((m) => ({ ...m, top: m.lane * LANE_H }));
  });

  /** Room above the lines for the rows of names. */
  readonly headroom = computed(
    () => LANE_H * Math.max(1, ...this.markerViews().map((m) => m.lane + 1)) + 4,
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.plot().nativeElement;
      const observer = new ResizeObserver(() => this.plotWidth.set(el.clientWidth));
      observer.observe(el);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  readonly hovered = computed(() => {
    const k = this.hover();
    const p = k == null ? null : this.points()[k];
    if (!p) return null;
    return {
      point: p,
      pct: pct(k!, this.points().length),
      date: formatDayHeader(p.date),
    };
  });

  onPointerMove(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    const n = this.points().length;
    if (!rect.width || n < 2) return;
    const k = Math.round(((event.clientX - rect.left) / rect.width) * (n - 1));
    const clamped = Math.max(0, Math.min(n - 1, k));
    if (clamped !== this.hover()) this.hover.set(clamped);
  }

  /** A finger lifting keeps the day it read; a mouse leaving clears it. */
  onPointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.hover.set(null);
  }

  /** The last measured day: the arrows start there. */
  readonly today = computed(() => {
    const planned = this.points().findIndex((p) => p.predicted);
    return (planned < 0 ? this.points().length : Math.max(1, planned)) - 1;
  });

  /** The readout as a sentence. */
  readonly reading = computed(() => {
    const h = this.hovered();
    return h && this.describe(h.point);
  });

  readonly summary = computed(() => {
    const pts = this.points();
    const now = pts[this.today()];
    if (!now) return '';
    return this.translate.instant('FORM.CHART_SUMMARY', {
      from: formatDayHeader(pts[0].date),
      to: formatDayHeader(pts[pts.length - 1].date),
      today: this.describe(now),
    });
  });

  private describe(p: PmcDataPoint): string {
    const t = (key: string) => this.translate.instant(`FORM.${key}`);
    const planned = p.predicted ? `, ${t('PLANNED')}` : '';
    return (
      `${formatDayHeader(p.date)}: ${t('FITNESS')} ${Math.round(p.ctl)}, ` +
      `${t('FATIGUE')} ${Math.round(p.atl)}, ${t('FORM')} ${formatSigned(p.tsb)}${planned}`
    );
  }

  private ticks(pts: PmcDataPoint[]): { pct: number; label: string }[] {
    const n = pts.length;
    const fmt = (date: string, opts: Intl.DateTimeFormatOptions) =>
      new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), opts);
    const months = pts
      .map((p, k) => ({ p, k }))
      .filter(({ p }) => p.date.endsWith('-01'))
      .map(({ p, k }) => ({ pct: pct(k, n), label: fmt(p.date, { month: 'short' }) }));
    if (months.length >= 3) return months;
    const step = Math.max(7, Math.round(n / 6 / 7) * 7);
    const out: { pct: number; label: string }[] = [];
    for (let k = 0; k < n; k += step) {
      out.push({ pct: pct(k, n), label: fmt(pts[k].date, { day: 'numeric', month: 'short' }) });
    }
    return out;
  }
}
