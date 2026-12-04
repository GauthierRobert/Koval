import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { AdvancedFilterKey, HistoryFiltersStore } from '../history-filters.store';

/** Local YYYY-MM-DD for a date input. */
function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export interface DatePreset {
  labelKey: string;
  from: () => string;
}

export const DATE_PRESETS: DatePreset[] = [
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_LAST_4_WEEKS',
    from: () => isoDay(new Date(Date.now() - 27 * 86_400_000)),
  },
  {
    labelKey: 'WORKOUT_HISTORY.FILTER_LAST_3_MONTHS',
    from: () => {
      const d = new Date();
      d.setMonth(d.getMonth() - 3);
      return isoDay(d);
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
  readonly closed = output<void>();
  readonly presets = DATE_PRESETS;

  isPreset(preset: DatePreset, from: string, to: string): boolean {
    return !to && from === preset.from();
  }

  applyPreset(preset: DatePreset, active: boolean): void {
    this.store.set('from', active ? '' : preset.from());
    this.store.set('to', '');
  }

  setText(key: 'from' | 'to', value: string): void {
    this.store.set(key, value ?? '');
  }

  setNumber(key: Exclude<AdvancedFilterKey, 'from' | 'to'>, value: number | null): void {
    this.store.set(key, value != null && !isNaN(value) ? value : null);
  }
}
