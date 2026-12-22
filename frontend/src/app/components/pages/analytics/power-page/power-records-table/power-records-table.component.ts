import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { uiLocale } from '../../../../../utils/locale.util';
import { RecordRow } from '../power-profile.utils';
import { formatFixed } from '../../../../shared/format/format.utils';

/** All-time bests per duration beside the selected period's, one selectable row each. */
@Component({
  selector: 'app-power-records-table',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './power-records-table.component.html',
  styleUrl: './power-records-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerRecordsTableComponent {
  readonly rows = input.required<RecordRow[]>();
  readonly perKg = input<number | null>(null);
  readonly weightKg = input<number | null>(null);
  readonly selected = input<number | null>(null);
  readonly periodLabel = input('');
  /** The same period in a word or two, for the stacked rows of a phone. */
  readonly periodShort = input('');
  readonly selectDuration = output<number>();

  readonly view = computed(() => {
    const kg = this.perKg();
    const weight = this.weightKg();
    const main = (w: number) => (kg ? `${formatFixed(w / kg, 2)} W/kg` : `${Math.round(w)} W`);
    const alt = (w: number) =>
      kg ? `${Math.round(w)} W` : weight ? `${formatFixed(w / weight, 1)} W/kg` : '';
    return this.rows().map((r) => ({
      duration: r.duration,
      label: r.label,
      best: main(r.best.watts),
      bestAlt: alt(r.best.watts),
      date: r.best.date
        ? new Date(r.best.date + 'T12:00:00').toLocaleDateString(uiLocale(), {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : '—',
      sessionId: r.best.sessionId,
      sessionTitle: r.best.sessionTitle ?? '',
      period: r.period ? main(r.period.watts) : '—',
      isNew: r.isNew,
      pct: r.ratio === null ? 0 : r.ratio * 100,
      pctLabel: r.ratio === null ? '—' : `${Math.round(r.ratio * 100)}%`,
      tone: r.ratio === null ? 'none' : r.ratio >= 0.995 ? 'best' : r.ratio > 0.95 ? 'near' : 'far',
      selected: r.duration === this.selected(),
    }));
  });
}
