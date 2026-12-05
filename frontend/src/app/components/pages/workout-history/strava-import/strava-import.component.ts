import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { STRAVA_IMPORT_RANGES, StravaSyncService } from '../../../../services/strava-sync.service';
import { uiLocale } from '../../../../utils/locale.util';

const RANGE_LABEL_KEYS: Record<number, string> = {
  7: 'WORKOUT_HISTORY.STRAVA_RANGE_1W',
  30: 'WORKOUT_HISTORY.STRAVA_RANGE_1M',
  90: 'WORKOUT_HISTORY.STRAVA_RANGE_3M',
};

/**
 * Strava history import: pick how far back to backfill (new activities arrive on their own
 * through the Strava webhook). Renders nothing while Strava is not linked. Used in the
 * "Add activity" menu and in the empty states.
 */
@Component({
  selector: 'app-strava-import',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslatePipe],
  templateUrl: './strava-import.component.html',
  styleUrl: './strava-import.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StravaImportComponent {
  private readonly stravaSync = inject(StravaSyncService);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  /** Emitted when an import starts (the menu closes; progress shows in the list). */
  readonly started = output<number>();

  readonly status$ = this.stravaSync.status$;
  readonly syncing$ = this.stravaSync.syncing$;
  readonly locale = uiLocale();
  readonly ranges = STRAVA_IMPORT_RANGES.map((days) => ({
    days,
    labelKey: RANGE_LABEL_KEYS[days],
  }));

  import(days: number): void {
    this.started.emit(days);
    this.stravaSync.importHistory(days).subscribe((result) => {
      if (result.skippedErrors > 0) {
        // Failed activities are not "up to date": say so instead of hiding them.
        this.toast.show(
          this.translate.instant('WORKOUT_HISTORY.SYNC_RESULT_FAILED', {
            count: result.skippedErrors,
          }),
          'warning',
        );
        if (result.newlyImported === 0) return;
      }
      const imported = result.newlyImported > 0;
      const message = imported
        ? this.translate.instant('WORKOUT_HISTORY.SYNC_RESULT_IMPORTED', {
            count: result.newlyImported,
          })
        : this.translate.instant('WORKOUT_HISTORY.SYNC_RESULT_UP_TO_DATE');
      this.toast.show(message, imported ? 'success' : 'info');
    });
  }
}
