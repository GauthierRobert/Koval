import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PowerRecord } from '../../../../../services/analytics.service';
import { ChartReaderComponent } from '../../../../shared/chart-reader/chart-reader.component';
import { formatFixed } from '../../../../shared/format/format.utils';
import { formatEffortDuration } from '../../../../../utils/effort-duration.util';

const T_MIN = 5;
const T_MAX = 7200;
const H = 340;
const X_TICKS = [5, 15, 60, 300, 1200, 3600, 7200];

const xOf = (t: number) =>
  ((Math.log(t) - Math.log(T_MIN)) / (Math.log(T_MAX) - Math.log(T_MIN))) * 1000;

/**
 * Best power against duration on a log axis: the selected period over the all-time best, with
 * FTP for reference and optionally another period to compare with. Clicking the plot selects the
 * nearest duration, as the records table does.
 */
@Component({
  selector: 'app-power-curve-plot',
  standalone: true,
  imports: [ChartReaderComponent, TranslatePipe],
  templateUrl: './power-curve-plot.component.html',
  styleUrl: './power-curve-plot.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerCurvePlotComponent {
  private readonly translate = inject(TranslateService);

  readonly allTime = input.required<PowerRecord[]>();
  readonly period = input<PowerRecord[]>([]);
  /** Body weight to plot W/kg; null plots watts. */
  readonly perKg = input<number | null>(null);
  readonly ftp = input<number | null>(null);
  readonly selected = input<number | null>(null);
  readonly periodLabel = input('');
  /** Another period's bests drawn for comparison (empty draws nothing). */
  readonly compare = input<PowerRecord[]>([]);
  readonly compareLabel = input('');
  readonly selectDuration = output<number>();

  readonly geometry = computed(() => {
    const kg = this.perKg();
    const v = (w: number) => (kg ? w / kg : w);
    const all = this.allTime();
    const per = this.period();
    const cmp = this.compare();
    const peak = Math.max(1, ...all.map((r) => v(r.watts)), ...cmp.map((r) => v(r.watts)));
    const step = kg ? 2 : 100;
    const yMax = Math.ceil((peak * 1.08) / step) * step;
    const y = (val: number) => H - 10 - (val / yMax) * (H - 30);
    const path = (rs: PowerRecord[]) =>
      rs
        .map(
          (r, i) =>
            `${i ? 'L' : 'M'}${xOf(r.durationSeconds).toFixed(1)} ${y(v(r.watts)).toFixed(1)}`,
        )
        .join('');
    const perPath = path(per);
    const ftp = this.ftp();
    const gridStep = (Math.ceil(yMax / 4 / step) || 1) * step;
    const grid: { value: number; y: number; top: number }[] = [];
    for (let g = gridStep; g < yMax; g += gridStep)
      grid.push({ value: g, y: y(g), top: (y(g) / H) * 100 });
    const sel = this.selected();
    const selAll = all.find((r) => r.durationSeconds === sel);
    const selCmp = cmp.find((r) => r.durationSeconds === sel);
    const selPer = per.find((r) => r.durationSeconds === sel);
    const selX = sel ? xOf(sel) / 10 : null;
    const fmt = (w: number) => this.format(w);
    return {
      allPath: path(all),
      comparePath: path(cmp),
      periodPath: perPath,
      periodArea:
        per.length > 1
          ? `${perPath}L${xOf(per[per.length - 1].durationSeconds).toFixed(1)} ${H}L${xOf(per[0].durationSeconds).toFixed(1)} ${H}Z`
          : '',
      ftpY: ftp ? y(v(ftp)) : null,
      ftpLabel: ftp ? fmt(ftp) : '',
      grid,
      ticks: X_TICKS.map((t) => ({ pct: xOf(t) / 10, label: formatEffortDuration(t) })),
      dots: per.map((r) => ({ left: xOf(r.durationSeconds) / 10, top: (y(v(r.watts)) / H) * 100 })),
      selection:
        selX !== null && selAll
          ? {
              left: selX,
              allTop: (y(v(selAll.watts)) / H) * 100,
              perTop: selPer ? (y(v(selPer.watts)) / H) * 100 : null,
              label: formatEffortDuration(sel!),
              best: fmt(selAll.watts),
              period: selPer ? fmt(selPer.watts) : '—',
              compare: selCmp ? fmt(selCmp.watts) : null,
              flip: selX > 65,
            }
          : null,
    };
  });

  private format(watts: number): string {
    const kg = this.perKg();
    return kg ? `${formatFixed(watts / kg, 2)} W/kg` : `${Math.round(watts)} W`;
  }

  /** The arrows read the same durations a click selects. */
  readonly readIndex = computed(() => {
    const at = this.allTime().findIndex((r) => r.durationSeconds === this.selected());
    return at < 0 ? null : at;
  });

  /** The tooltip as a sentence. */
  readonly reading = computed(() => {
    const s = this.geometry().selection;
    if (!s) return null;
    const best = `${this.translate.instant('POWER.BEST_SHORT')} ${s.best}`;
    const compare = s.compare ? [`${this.compareLabel()} ${s.compare}`] : [];
    return [`${s.label}: ${this.periodLabel()} ${s.period}`, best, ...compare].join(', ');
  });

  /** First and last point of the all-time curve, for its one-sentence summary. */
  readonly ends = computed(() => {
    const all = this.allTime();
    const text = (r: PowerRecord | undefined) => (r ? this.format(r.watts) : '—');
    const span = (r: PowerRecord | undefined) => formatEffortDuration(r?.durationSeconds ?? 0);
    const last = all[all.length - 1];
    return { first: text(all[0]), short: span(all[0]), last: text(last), long: span(last) };
  });

  read(index: number | null): void {
    const record = index === null ? null : this.allTime()[index];
    if (record) this.selectDuration.emit(record.durationSeconds);
  }

  onClick(event: MouseEvent): void {
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const x = ((event.clientX - rect.left) / rect.width) * 1000;
    const durations = this.allTime().map((r) => r.durationSeconds);
    if (!durations.length) return;
    const nearest = durations.reduce((a, b) =>
      Math.abs(xOf(b) - x) < Math.abs(xOf(a) - x) ? b : a,
    );
    this.selectDuration.emit(nearest);
  }
}
