import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ThresholdHistoryItem } from '../../../../services/threshold-history.service';
import { SportType } from '../../../../services/zone';
import { toDateKey } from '../../../../utils/date.utils';
import { LoadState } from '../../../../utils/load-state.util';
import { uiLocale } from '../../../../utils/locale.util';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { buildTracks } from './threshold-history.utils';

/**
 * Timeline of the athlete's threshold values for the selected sport: a step line and the last
 * changes per threshold. Session load is computed against the value valid on the session date.
 */
@Component({
  selector: 'app-threshold-history',
  standalone: true,
  imports: [LoadErrorComponent, TranslatePipe],
  templateUrl: './threshold-history.component.html',
  styleUrl: './threshold-history.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdHistoryComponent {
  readonly sport = input<SportType>('CYCLING');
  readonly history = input.required<LoadState<ThresholdHistoryItem[]>>();
  readonly retry = output<void>();

  readonly tracks = computed(() =>
    buildTracks(this.history().data ?? [], this.sport(), toDateKey(new Date())),
  );

  formatDate(date: string): string {
    return new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
