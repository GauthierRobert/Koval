import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../../services/auth.service';
import { ThresholdHistoryService } from '../../../../services/threshold-history.service';
import { SportType } from '../../../../services/zone';
import { toDateKey } from '../../../../utils/date.utils';
import { uiLocale } from '../../../../utils/locale.util';
import { buildTracks } from './threshold-history.utils';

/**
 * Timeline of the athlete's threshold values for the selected sport: a step line and the last
 * changes per threshold. Session load is computed against the value valid on the session date.
 * Reloads whenever the saved profile changes.
 */
@Component({
  selector: 'app-threshold-history',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './threshold-history.component.html',
  styleUrl: './threshold-history.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdHistoryComponent {
  private readonly history = inject(ThresholdHistoryService);
  private readonly auth = inject(AuthService);

  readonly sport = input<SportType>('CYCLING');

  private readonly items$ = this.auth.user$.pipe(
    switchMap(() => this.history.getHistory().pipe(catchError(() => of([])))),
  );

  readonly tracks$ = combineLatest([this.items$, toObservable(this.sport)]).pipe(
    map(([items, sport]) => buildTracks(items, sport, toDateKey(new Date()))),
  );

  formatDate(date: string): string {
    return new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
