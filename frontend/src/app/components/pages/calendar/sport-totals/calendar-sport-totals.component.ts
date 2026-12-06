import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SportTotals, toTotalsRows } from '../calendar-totals.util';

/**
 * Done versus planned time, TSS and distance per sport. `full` is the strip under the week view;
 * `compact` is the per-sport list in the month grid's week-total column.
 */
@Component({
  selector: 'app-calendar-sport-totals',
  standalone: true,
  imports: [SportIconComponent, TranslatePipe],
  templateUrl: './calendar-sport-totals.component.html',
  styleUrl: './calendar-sport-totals.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarSportTotalsComponent {
  readonly sports = input.required<SportTotals[]>();
  readonly density = input<'full' | 'compact'>('full');

  readonly rows = computed(() => toTotalsRows(this.sports()));
}
