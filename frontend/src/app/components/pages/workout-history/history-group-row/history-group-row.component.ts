import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionGroup } from '../workout-history-grouping';
import { formatShortDate, formatShortDuration, sessionTss } from '../history-list.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** A brick or race (sessions chained on one day) shown as one row; opens its first leg. */
@Component({
  selector: 'app-history-group-row',
  standalone: true,
  imports: [IconComponent, TranslatePipe, SportIconComponent],
  templateUrl: './history-group-row.component.html',
  styleUrl: '../history-session-row/history-session-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryGroupRowComponent {
  readonly group = input.required<SessionGroup>();
  readonly title = input.required<string>();
  readonly selected = input(false);
  readonly compact = input(false);
  readonly ftp = input<number | null>(null);

  readonly open = output<SessionGroup>();

  readonly date = computed(() => formatShortDate(this.group().startTime));
  readonly duration = computed(() => formatShortDuration(this.group().movingSeconds));
  readonly tss = computed(() =>
    this.group().sessions.reduce((acc, s) => acc + (sessionTss(s, this.ftp()) ?? 0), 0),
  );
  readonly railTitle = computed(() => `${this.title()} · ${this.date()}`);
}
