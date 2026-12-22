import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { HistoryAddMenuComponent } from '../history-add-menu/history-add-menu.component';
import { HistoryFiltersStore, HistorySport } from '../history-filters.store';

import { IconComponent } from '../../../shared/icon/icon.component';

const SPORTS: { value: HistorySport; labelKey: string }[] = [
  { value: null, labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_ALL' },
  { value: 'CYCLING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_BIKE' },
  { value: 'RUNNING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_RUN' },
  { value: 'SWIMMING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_SWIM' },
];

const MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/** Top of the activity list: title, list menu (export, hide) and Add, then the filters. */
@Component({
  selector: 'app-history-list-header',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    TranslatePipe,
    SportIconComponent,
    HistoryAddMenuComponent,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
  ],
  templateUrl: './history-list-header.component.html',
  styleUrl: './history-list-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryListHeaderComponent {
  readonly filters = inject(HistoryFiltersStore);

  /** The list sits beside the analysis (desktop), so it can be hidden. */
  readonly canHide = input(false);
  /** Nothing listed: there is nothing to export. */
  readonly empty = input(false);
  /** A session is open next to the list: its title is the page's h1, not this one. */
  readonly beside = input(false);
  readonly importing = input(false);

  readonly openFilters = output<void>();
  readonly uploadFit = output<void>();
  readonly addManual = output<void>();
  readonly exportCsv = output<void>();
  readonly hideList = output<void>();

  readonly sports = SPORTS;
  readonly positions = MENU_POSITIONS;
  menuOpen = false;

  run(action: OutputEmitterRef<void>): void {
    this.menuOpen = false;
    action.emit();
  }
}
