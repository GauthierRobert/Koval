import { ChangeDetectionStrategy, Component, ElementRef, inject, Input } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { STRAVA_IMPORT_RANGES, StravaSyncService } from '../../../../services/strava-sync.service';

const RANGE_LABEL_KEYS: Record<number, string> = {
  7: 'WORKOUT_HISTORY.STRAVA_RANGE_1W',
  30: 'WORKOUT_HISTORY.STRAVA_RANGE_1M',
  90: 'WORKOUT_HISTORY.STRAVA_RANGE_3M',
};

/**
 * Strava history import: a button + range menu that backfills past activities (new ones arrive
 * automatically through the Strava webhook). Renders nothing while Strava is not linked.
 * The menu lives in a CDK overlay so it is never clipped by the collapsed activity rail.
 */
@Component({
  selector: 'app-strava-import-button',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslatePipe, CdkConnectedOverlay, CdkOverlayOrigin],
  templateUrl: './strava-import-button.component.html',
  styleUrl: './strava-import-button.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StravaImportButtonComponent {
  /** `icon`: compact toolbar button; `cta`: labelled button (empty states). */
  @Input() variant: 'icon' | 'cta' = 'icon';

  private readonly stravaSync = inject(StravaSyncService);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly status$ = this.stravaSync.status$;
  readonly syncing$ = this.stravaSync.syncing$;
  readonly ranges = STRAVA_IMPORT_RANGES.map((days) => ({
    days,
    labelKey: RANGE_LABEL_KEYS[days],
  }));

  readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'top', offsetX: 6 },
  ];

  menuOpen = false;

  toggle(): void {
    this.menuOpen = !this.menuOpen;
  }

  close(): void {
    this.menuOpen = false;
  }

  onOutsideClick(event: MouseEvent): void {
    // The trigger handles its own clicks (toggle); only close for clicks elsewhere.
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  onOverlayKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.close();
      this.host.nativeElement.querySelector('button')?.focus();
    }
  }

  import(days: number): void {
    this.close();
    this.stravaSync.importHistory(days).subscribe((result) => {
      const message =
        result.newlyImported > 0
          ? this.translate.instant('WORKOUT_HISTORY.SYNC_RESULT_IMPORTED', {
              count: result.newlyImported,
            })
          : this.translate.instant('WORKOUT_HISTORY.SYNC_RESULT_UP_TO_DATE');
      this.toast.show(message, result.newlyImported > 0 ? 'success' : 'info');
    });
  }
}
