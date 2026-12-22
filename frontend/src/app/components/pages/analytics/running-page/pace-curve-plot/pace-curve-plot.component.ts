import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PaceRecord } from '../../../../../services/running-analytics.service';
import { ChartReaderComponent } from '../../../../shared/chart-reader/chart-reader.component';
import { formatPace, paceOf } from '../running.utils';
import { formatEffortDuration } from '../../../../../utils/effort-duration.util';

const T_MIN = 30;
const T_MAX = 10800;
const H = 340;
const X_TICKS = [30, 120, 300, 1200, 3600, 10800];

const xOf = (t: number) =>
  ((Math.log(t) - Math.log(T_MIN)) / (Math.log(T_MAX) - Math.log(T_MIN))) * 1000;

/**
 * Best pace against duration on a log axis: the period over the all-time best, with critical
 * speed for reference. Faster is higher. Clicking the plot selects the nearest duration.
 */
@Component({
  selector: 'app-pace-curve-plot',
  standalone: true,
  imports: [ChartReaderComponent, TranslatePipe],
  templateUrl: './pace-curve-plot.component.html',
  // Same look as the power curve on the Power page.
  styleUrl: '../../power-page/power-curve-plot/power-curve-plot.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaceCurvePlotComponent {
  private readonly translate = inject(TranslateService);

  readonly allTime = input.required<PaceRecord[]>();
  readonly period = input<PaceRecord[]>([]);
  /** Critical speed (m/s) drawn as a reference line; null hides it. */
  readonly criticalSpeed = input<number | null>(null);
  readonly selected = input<number | null>(null);
  readonly periodLabel = input('');
  /** An earlier period's bests drawn for comparison (empty draws nothing). */
  readonly compare = input<PaceRecord[]>([]);
  readonly compareLabel = input('');
  readonly selectDuration = output<number>();

  readonly geometry = computed(() => {
    const all = this.allTime();
    const per = this.period();
    const cmp = this.compare();
    const cs = this.criticalSpeed();
    const speeds = [...all, ...per, ...cmp].map((r) => r.speedMps).concat(cs ? [cs] : []);
    const top = Math.max(...speeds, 1);
    const bottom = Math.min(...speeds, top);
    const pad = Math.max(0.15, (top - bottom) * 0.12);
    const yMax = top + pad;
    const yMin = Math.max(0, bottom - pad);
    const y = (v: number) => H - 10 - ((v - yMin) / (yMax - yMin)) * (H - 30);
    const path = (rs: PaceRecord[]) =>
      rs
        .map(
          (r, i) =>
            `${i ? 'L' : 'M'}${xOf(r.durationSeconds).toFixed(1)} ${y(r.speedMps).toFixed(1)}`,
        )
        .join('');
    const perPath = path(per);
    const grid = [1, 2, 3].map((i) => {
      const v = yMin + ((yMax - yMin) * i) / 4;
      return { value: formatPace(paceOf(v)), y: y(v), top: (y(v) / H) * 100 };
    });
    const sel = this.selected();
    const selAll = all.find((r) => r.durationSeconds === sel);
    const selCmp = cmp.find((r) => r.durationSeconds === sel);
    const selPer = per.find((r) => r.durationSeconds === sel);
    const selX = sel ? xOf(sel) / 10 : null;
    return {
      allPath: path(all),
      comparePath: path(cmp),
      periodPath: perPath,
      periodArea:
        per.length > 1
          ? `${perPath}L${xOf(per[per.length - 1].durationSeconds).toFixed(1)} ${H}L${xOf(per[0].durationSeconds).toFixed(1)} ${H}Z`
          : '',
      csY: cs ? y(cs) : null,
      csLabel: cs ? `${formatPace(paceOf(cs))}/km` : '',
      grid,
      ticks: X_TICKS.map((t) => ({ pct: xOf(t) / 10, label: formatEffortDuration(t) })),
      dots: per.map((r) => ({ left: xOf(r.durationSeconds) / 10, top: (y(r.speedMps) / H) * 100 })),
      selection:
        selX !== null && selAll
          ? {
              left: selX,
              allTop: (y(selAll.speedMps) / H) * 100,
              perTop: selPer ? (y(selPer.speedMps) / H) * 100 : null,
              label: formatEffortDuration(sel!),
              best: `${formatPace(selAll.paceSecondsPerKm)}/km`,
              compare: selCmp ? `${formatPace(selCmp.paceSecondsPerKm)}/km` : null,
              period: selPer ? `${formatPace(selPer.paceSecondsPerKm)}/km` : '—',
              // Flip early: the default 20 min selection sits right of centre and phones are narrow.
              flip: selX > 45,
            }
          : null,
    };
  });

  /** The arrows read the same durations a click selects. */
  readonly readIndex = computed(() => {
    const at = this.allTime().findIndex((r) => r.durationSeconds === this.selected());
    return at < 0 ? null : at;
  });

  /** The tooltip as a sentence. */
  readonly reading = computed(() => {
    const s = this.geometry().selection;
    if (!s) return null;
    const best = `${this.translate.instant('RUNNING.BEST_SHORT')} ${s.best}`;
    const compare = s.compare ? [`${this.compareLabel()} ${s.compare}`] : [];
    return [`${s.label}: ${this.periodLabel()} ${s.period}`, best, ...compare].join(', ');
  });

  /** First and last point of the all-time curve, for its one-sentence summary. */
  readonly ends = computed(() => {
    const all = this.allTime();
    const text = (r: PaceRecord | undefined) => (r ? `${formatPace(r.paceSecondsPerKm)}/km` : '—');
    const span = (r: PaceRecord | undefined) => formatEffortDuration(r?.durationSeconds ?? 0);
    const last = all[all.length - 1];
    return { first: text(all[0]), short: span(all[0]), last: text(last), long: span(last) };
  });

  read(index: number | null): void {
    const record = index === null ? null : this.allTime()[index];
    if (record) this.selectDuration.emit(record.durationSeconds);
  }

  onClick(event: MouseEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const durations = this.allTime().map((r) => r.durationSeconds);
    if (!rect.width || !durations.length) return;
    const x = ((event.clientX - rect.left) / rect.width) * 1000;
    this.selectDuration.emit(
      durations.reduce((a, b) => (Math.abs(xOf(b) - x) < Math.abs(xOf(a) - x) ? b : a)),
    );
  }
}
