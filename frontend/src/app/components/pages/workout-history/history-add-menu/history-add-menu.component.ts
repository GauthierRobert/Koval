import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe } from '@ngx-translate/core';
import { StravaSyncService } from '../../../../services/strava-sync.service';
import { ShellUiService } from '../../../../services/shell-ui.service';
import { StravaImportComponent } from '../strava-import/strava-import.component';

import { IconComponent } from '../../../shared/icon/icon.component';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  // Icon rail: open to the right of the button.
  { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'top', offsetX: 8 },
];

/**
 * The single "Add" entry point of the activity list: import from Strava (or connect it),
 * upload a FIT file, or log a session by hand. A CDK overlay so the icon rail never clips it.
 */
@Component({
  selector: 'app-history-add-menu',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    TranslatePipe,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    StravaImportComponent,
  ],
  templateUrl: './history-add-menu.component.html',
  styleUrl: './history-add-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryAddMenuComponent {
  private readonly shell = inject(ShellUiService);

  /** Icon-only trigger (collapsed rail). */
  readonly compact = input(false);
  /** A FIT file is being parsed/uploaded. */
  readonly importing = input(false);

  readonly uploadFit = output<void>();
  readonly addManual = output<void>();

  readonly stravaStatus$ = inject(StravaSyncService).status$;
  readonly syncing$ = inject(StravaSyncService).syncing$;
  readonly positions = POSITIONS;
  open = false;

  close(): void {
    this.open = false;
  }

  connectStrava(): void {
    this.close();
    this.shell.requestConnectedApps();
  }

  pickFit(): void {
    this.close();
    this.uploadFit.emit();
  }

  pickManual(): void {
    this.close();
    this.addManual.emit();
  }
}
