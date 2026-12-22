import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import { HistoryService } from '../../../../services/history.service';
import { toDateKey } from '../../../../utils/date.utils';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { AdvancedFilterKey, HistoryFiltersStore } from '../history-filters.store';

/** The first day `months` calendar months ago, or the last one of that month (`end`). */
function monthDay(monthsAgo: number, end = false): string {
  const now = new Date();
  return toDateKey(
    new Date(now.getFullYear(), now.getMonth() - monthsAgo + (end ? 1 : 0), end ? 0 : 1),
  );
}

export interface DatePreset {
  labelKey: string;
  from: () => string;
  /** Last day; none = up to today. */
  to?: () => string;
}

export const DATE_PRESETS: DatePreset[] = [
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_LAST_4_WEEKS',
    from: () => toDateKey(new Date(Date.now() - 27 * 86_400_000)),
  },
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_LAST_MONTH',
    from: () => monthDay(1),
    to: () => monthDay(1, true),
  },
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_LAST_3_MONTHS',
    from: () => {
      const d = new Date();
      d.setMonth(d.getMonth() - 3);
      return toDateKey(d);
    },
  },
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_THIS_YEAR',
    from: () => `${new Date().getFullYear()}-01-01`,
  },
];

/** Advanced filters of the activity list (date, duration, load). Applied as they change. */
@Component({
  selector: 'app-history-filters-dialog',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe, ModalShellComponent],
  templateUrl: './history-filters-dialog.component.html',
  styleUrl: './history-filters-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryFiltersDialogComponent {
  readonly store = inject(HistoryFiltersStore);
  private readonly history = inject(HistoryService);
  readonly closed = output<void>();
  readonly presets = DATE_PRESETS;

  /** What the list shows with these filters; null while it loads or when it failed. More may exist on the server. */
  readonly found$ = this.history.historyState$.pipe(
    map((s) => (s.loading || s.failed ? null : { count: s.sessions.length, more: s.hasMore })),
  );

  readonly failed$ = this.history.historyState$.pipe(map((s) => s.failed));

  retry(): void {
    this.history.retryHistory();
  }

  /** The lower bound is above the upper one: nothing can match. */
  reversed(low: string | number | null, high: string | number | null): boolean {
    return low != null && low !== '' && high != null && high !== '' && low > high;
  }

  isPreset(preset: DatePreset, from: string, to: string): boolean {
    return from === preset.from() && to === (preset.to?.() ?? '');
  }

  applyPreset(preset: DatePreset, active: boolean): void {
    this.store.set('from', active ? '' : preset.from());
    this.store.set('to', active ? '' : (preset.to?.() ?? ''));
  }

  setText(key: 'from' | 'to', value: string): void {
    this.store.set(key, value ?? '');
  }

  setNumber(key: Exclude<AdvancedFilterKey, 'from' | 'to'>, value: number | null): void {
    this.store.set(key, value != null && !isNaN(value) ? value : null);
  }
}
