import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { elementWidth } from '../../pages/session-analysis/analysis/use-width';
import { AlignmentHistoryPoint, alignmentZone } from '../../../models/alignment.model';
import { formatPercent } from '../../../utils/percent.util';
import { PercentTextPipe } from '../../../utils/percent.pipe';
import { formatDayHeader } from '../../../utils/date.utils';

interface PlottedPoint {
  cx: number;
  cy: number;
  score: number;
  zone: 'green' | 'red';
  label: string;
}

interface ChartVm {
  width: number;
  /** Where the plot starts: the labels of the axis keep to the left of it. */
  left: number;
  points: PlottedPoint[];
  linePath: string;
  bandY: number;
  bandHeight: number;
  baselineY: number;
  yTicks: { y: number; label: number }[];
  xLabels: { x: number; label: string; anchor: string }[];
}

/** Pixels per rem: the reader's text size, which the labels follow. */
function rootFontSize(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/**
 * Line/scatter of plan-alignment percentage over time. The 90–110% on-target band is shaded green;
 * points outside it are red, inside green. Drawn at its real width, so the labels stay readable on a phone.
 */
@Component({
  selector: 'app-alignment-evolution-chart',
  standalone: true,
  imports: [PercentTextPipe, TranslatePipe],
  templateUrl: './alignment-evolution-chart.component.html',
  styleUrl: './alignment-evolution-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlignmentEvolutionChartComponent {
  readonly H = 240;
  private readonly padR = 10;
  private readonly padT = 14;
  private readonly padB = 28;

  readonly points = input.required<AlignmentHistoryPoint[]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly width = elementWidth(() => this.host);
  readonly vm = computed<ChartVm | null>(() => {
    const data = this.points();
    const width = this.width();
    return width > 0 && data?.length ? this.build(data, width) : null;
  });

  private build(data: AlignmentHistoryPoint[], width: number): ChartVm {
    const left = 2.75 * rootFontSize();
    const plotW = width - left - this.padR;
    const plotH = this.H - this.padT - this.padB;

    const scores = data.map((d) => d.effectiveScore);
    const yMin = Math.min(80, Math.min(...scores) - 5);
    const yMax = Math.max(120, Math.max(...scores) + 5);

    const x = (i: number) =>
      data.length <= 1 ? left + plotW / 2 : left + (i / (data.length - 1)) * plotW;
    const y = (score: number) => this.padT + (1 - (score - yMin) / (yMax - yMin)) * plotH;

    const points: PlottedPoint[] = data.map((d, i) => ({
      cx: x(i),
      cy: y(d.effectiveScore),
      score: d.effectiveScore,
      zone: alignmentZone(d.effectiveScore),
      label: `${this.formatDate(d.date)} · ${d.title ?? ''} · ${formatPercent(d.effectiveScore)}`,
    }));

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.cx} ${p.cy}`).join(' ');

    const tickValues = [...new Set([Math.round(yMin), 90, 100, 110, Math.round(yMax)])]
      .filter((v) => v >= yMin && v <= yMax)
      .sort((a, b) => a - b);

    return {
      width,
      left,
      points,
      linePath,
      bandY: y(110),
      bandHeight: y(90) - y(110),
      baselineY: y(100),
      yTicks: tickValues.map((v) => ({ y: y(v), label: v })),
      xLabels: this.xLabels(data, x),
    };
  }

  private xLabels(data: AlignmentHistoryPoint[], x: (i: number) => number) {
    if (data.length === 0) return [];
    const labels = [{ x: x(0), label: this.formatDate(data[0].date), anchor: 'start' }];
    if (data.length > 1) {
      labels.push({
        x: x(data.length - 1),
        label: this.formatDate(data[data.length - 1].date),
        anchor: 'end',
      });
    }
    return labels;
  }

  private formatDate(iso: string): string {
    if (!iso) return '';
    return formatDayHeader(iso, 'date');
  }
}
