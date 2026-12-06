import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { uiLocale } from '../../../../utils/locale.util';
import { SeasonMonth } from '../race-map/race-prep.utils';

interface MonthBar extends SeasonMonth {
  label: string;
  /** Year shown under January and the first month, so the strip reads across seasons. */
  year: string | null;
  /** Bar height relative to the busiest month. */
  height: number;
  ariaLabel: string;
}

/**
 * The races on the map spread over the coming months, each bar split by prep window (green: a
 * full build fits, orange: tight, grey: too soon) with the athlete's goals flagged above their
 * month. Clicking a month narrows the map and the list to it; clicking it again clears it. A
 * toggle hides the races too soon to train for.
 */
@Component({
  selector: 'app-race-season-strip',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './race-season-strip.component.html',
  styleUrl: './race-season-strip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceSeasonStripComponent {
  readonly months = input.required<SeasonMonth[]>();
  /** Selected month (`YYYY-MM`), or null for every month. */
  readonly selected = input<string | null>(null);
  readonly selectedChange = output<string | null>();
  /** Whether races too soon to train for are hidden. */
  readonly preparableOnly = input(false);
  readonly preparableOnlyChange = output<boolean>();

  private readonly monthFormat = new Intl.DateTimeFormat(uiLocale(), { month: 'short' });
  private readonly longFormat = new Intl.DateTimeFormat(uiLocale(), {
    month: 'long',
    year: 'numeric',
  });

  readonly bars = computed<MonthBar[]>(() => {
    const months = this.months();
    const max = Math.max(1, ...months.map((m) => m.total));
    return months.map((m, i) => {
      const [y, mo] = m.key.split('-').map(Number);
      const date = new Date(y, mo - 1, 1);
      return {
        ...m,
        label: this.monthFormat.format(date),
        year: i === 0 || mo === 1 ? String(y) : null,
        height: m.total === 0 ? 0 : Math.max(8, Math.round((m.total / max) * 100)),
        ariaLabel: this.longFormat.format(date),
      };
    });
  });

  toggle(key: string): void {
    this.selectedChange.emit(this.selected() === key ? null : key);
  }
}
