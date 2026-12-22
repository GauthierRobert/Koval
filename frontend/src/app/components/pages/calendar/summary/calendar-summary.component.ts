import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SportTotals, toTotalsRows } from '../calendar-totals.util';
import { LoadSummary, PlanWeekLabel } from '../calendar.utils';
import { formatDuration } from '../../../shared/format/format.utils';

interface Metric {
  labelKey: string;
  done: string;
  planned: string | null;
  /** 0–1 share of the plan already done; null when nothing was planned. */
  ratio: number | null;
  /** More was done than planned: "18 of 7" would read wrong. */
  over: boolean;
}

function ratio(done: number, planned: number): number | null {
  return planned > 0 ? Math.min(1, done / planned) : null;
}

/**
 * Done versus planned for the visible period, in total and per sport, plus the training-plan week
 * it belongs to.
 */
@Component({
  selector: 'app-calendar-summary',
  standalone: true,
  imports: [RouterLink, SportIconComponent, TranslatePipe],
  templateUrl: './calendar-summary.component.html',
  styleUrl: './calendar-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarSummaryComponent {
  readonly summary = input.required<LoadSummary>();
  readonly sports = input<SportTotals[]>([]);
  readonly plan = input<PlanWeekLabel | null>(null);
  readonly loading = input(false);

  readonly rows = computed(() => toTotalsRows(this.sports()));

  readonly metrics = computed<Metric[]>(() => {
    const s = this.summary();
    return [
      {
        labelKey: 'CALENDAR.SUMMARY_TIME',
        done: formatDuration(s.doneSec),
        planned: s.plannedSec ? formatDuration(s.plannedSec) : null,
        ratio: ratio(s.doneSec, s.plannedSec),
        over: s.doneSec > s.plannedSec,
      },
      {
        labelKey: 'CALENDAR.SUMMARY_LOAD',
        done: String(Math.round(s.doneTss)),
        planned: s.plannedTss ? String(Math.round(s.plannedTss)) : null,
        ratio: ratio(s.doneTss, s.plannedTss),
        over: s.doneTss > s.plannedTss,
      },
      {
        labelKey: 'CALENDAR.SUMMARY_SESSIONS',
        done: String(s.doneCount),
        planned: s.plannedCount ? String(s.plannedCount) : null,
        ratio: ratio(s.doneCount, s.plannedCount),
        over: s.doneCount > s.plannedCount,
      },
    ];
  });
}
