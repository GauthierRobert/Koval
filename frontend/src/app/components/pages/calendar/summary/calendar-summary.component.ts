import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDurationShort, LoadSummary, PlanWeekLabel } from '../calendar.utils';

interface Metric {
  labelKey: string;
  done: string;
  planned: string | null;
  /** 0–1 share of the plan already done; null when nothing was planned. */
  ratio: number | null;
}

function ratio(done: number, planned: number): number | null {
  return planned > 0 ? Math.min(1, done / planned) : null;
}

/** Done versus planned for the visible period, plus the training-plan week it belongs to. */
@Component({
  selector: 'app-calendar-summary',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './calendar-summary.component.html',
  styleUrl: './calendar-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarSummaryComponent {
  readonly summary = input.required<LoadSummary>();
  readonly plan = input<PlanWeekLabel | null>(null);
  readonly loading = input(false);

  readonly metrics = computed<Metric[]>(() => {
    const s = this.summary();
    return [
      {
        labelKey: 'CALENDAR.SUMMARY_TIME',
        done: formatDurationShort(s.doneSec) || '0m',
        planned: s.plannedSec ? formatDurationShort(s.plannedSec) : null,
        ratio: ratio(s.doneSec, s.plannedSec),
      },
      {
        labelKey: 'CALENDAR.SUMMARY_LOAD',
        done: String(Math.round(s.doneTss)),
        planned: s.plannedTss ? String(Math.round(s.plannedTss)) : null,
        ratio: ratio(s.doneTss, s.plannedTss),
      },
      {
        labelKey: 'CALENDAR.SUMMARY_SESSIONS',
        done: String(s.doneCount),
        planned: s.plannedCount ? String(s.plannedCount) : null,
        ratio: ratio(s.doneCount, s.plannedCount),
      },
    ];
  });
}
