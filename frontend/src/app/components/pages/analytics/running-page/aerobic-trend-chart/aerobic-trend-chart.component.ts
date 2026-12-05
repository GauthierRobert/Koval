import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AerobicTrend } from '../../../../../services/running-analytics.service';
import { formatDay, formatPace, paceOf } from '../running.utils';

const H = 280;
const DAY_MS = 86_400_000;
const time = (date: string) => new Date(date + 'T12:00:00').getTime();

/**
 * Efficiency of the counted runs over the period: one dot per run, the weekly median as a line
 * and the fitted trend as a dashed line. Higher is fitter.
 */
@Component({
  selector: 'app-aerobic-trend-chart',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './aerobic-trend-chart.component.html',
  styleUrls: [
    '../../power-page/power-curve-plot/power-curve-plot.component.css',
    './aerobic-trend-chart.component.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AerobicTrendChartComponent {
  readonly trend = input.required<AerobicTrend>();

  readonly geometry = computed(() => {
    const t = this.trend();
    const runs = t.runs.filter((r) => r.included && r.efficiency != null);
    const t0 = time(t.from);
    const t1 = Math.max(time(t.to), t0 + DAY_MS);
    const x = (date: string, offsetDays = 0) =>
      ((time(date) + offsetDays * DAY_MS - t0) / (t1 - t0)) * 1000;
    const values = runs.map((r) => r.efficiency!).concat(t.weeks.map((w) => w.efficiency));
    const top = Math.max(...values, 0.1);
    const bottom = Math.min(...values, top);
    const pad = Math.max(0.04, (top - bottom) * 0.15);
    const yMax = top + pad;
    const yMin = Math.max(0, bottom - pad);
    const y = (v: number) => H - 10 - ((v - yMin) / (yMax - yMin)) * (H - 30);

    const fit = t.trend;
    const first = runs[0]?.date;
    const last = runs[runs.length - 1]?.date;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const d = new Date(t0 + f * (t1 - t0)).toISOString().slice(0, 10);
      return { pct: f * 100, label: formatDay(d) };
    });
    return {
      weekPath: t.weeks
        .map(
          (w, i) => `${i ? 'L' : 'M'}${x(w.weekStart, 3).toFixed(1)} ${y(w.efficiency).toFixed(1)}`,
        )
        .join(''),
      trendPath:
        fit && first && last
          ? `M${x(first).toFixed(1)} ${y(fit.startEfficiency).toFixed(1)}L${x(last).toFixed(1)} ${y(fit.endEfficiency).toFixed(1)}`
          : '',
      grid: [1, 2, 3].map((i) => {
        const v = yMin + ((yMax - yMin) * i) / 4;
        return { value: v.toFixed(2), y: y(v), top: (y(v) / H) * 100 };
      }),
      dots: runs.map((r) => ({
        id: r.sessionId,
        left: x(r.date) / 10,
        top: (y(r.efficiency!) / H) * 100,
        title: `${formatDay(r.date)} · ${r.efficiency!.toFixed(2)} · ${formatPace(paceOf(r.speedMps ?? 0))}/km @ ${r.avgHeartRate} bpm`,
      })),
      ticks,
    };
  });
}
