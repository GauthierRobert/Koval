import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PmcDataPoint } from '../../../../services/metrics.service';
import { LoadErrorLineComponent } from '../../analytics/load-error-line/load-error-line.component';
import { uiLocale } from '../../../../utils/locale.util';
import { formZone } from '../../../../utils/form-zone.util';
import { daysBetween, GoalProjection, RAMP_RATE_LIMIT, WeekLoad, weekVsUsual } from '../form.utils';

const dayLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

/** Where form is heading (race day or peak), whether the week was too hard, and how fast fitness moves. */
@Component({
  selector: 'app-form-insights',
  standalone: true,
  imports: [DecimalPipe, LoadErrorLineComponent, RouterLink, TranslatePipe],
  templateUrl: './form-insights.component.html',
  styleUrl: './form-insights.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormInsightsComponent {
  readonly projection = input<GoalProjection | null>(null);
  /** Best projected form when no goal is in reach. */
  readonly peak = input<PmcDataPoint | null>(null);
  readonly scheduledCount = input(0);
  readonly rampWeeks = input<number[]>([]);
  readonly loadWeeks = input<WeekLoad[]>([]);
  /** Links to the athlete's own plan and calendar (hidden when a coach views an athlete). */
  readonly ownData = input(true);
  /** The goals could not be loaded: a missing race must not read as "no race". */
  readonly goalsFailed = input(false);
  readonly retryGoals = output<void>();

  readonly race = computed(() => {
    const p = this.projection();
    if (!p) return null;
    return {
      title: p.goal.title,
      date: dayLabel(p.date),
      tsb: p.point.tsb,
      zone: formZone(p.point.tsb),
      ctl: p.point.ctl,
      peakTsb: p.peak?.tsb ?? null,
      peakDate: p.peak ? dayLabel(p.peak.date) : null,
      daysEarly: p.peak ? daysBetween(p.peak.date, p.date) : 0,
    };
  });

  readonly peakView = computed(() => {
    const p = this.peak();
    return p ? { tsb: p.tsb, zone: formZone(p.tsb), ctl: p.ctl, date: dayLabel(p.date) } : null;
  });

  readonly ramp = computed(() => {
    const weeks = this.rampWeeks();
    const current = weeks.at(-1) ?? 0;
    const max = Math.max(RAMP_RATE_LIMIT, ...weeks.map(Math.abs));
    return {
      current,
      state: current > RAMP_RATE_LIMIT ? 'HIGH' : current < 0 ? 'FALLING' : 'OK',
      bars: weeks.map((v) => ({
        height: Math.max(4, (Math.abs(v) / max) * 100),
        high: v > RAMP_RATE_LIMIT,
        negative: v < 0,
      })),
    };
  });

  readonly load = computed(() => {
    const weeks = this.loadWeeks();
    const done = weeks.filter((w) => !w.planned);
    const max = Math.max(1, ...weeks.map((w) => w.tss));
    return {
      thisWeek: done.at(-1)?.tss ?? 0,
      vsUsual: weekVsUsual(weeks),
      bars: weeks.map((w, i) => ({
        height: Math.max(2, (w.tss / max) * 100),
        planned: w.planned,
        current: !w.planned && i === done.length - 1,
      })),
    };
  });
}
