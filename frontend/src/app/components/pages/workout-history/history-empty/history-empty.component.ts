import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { StravaSyncService } from '../../../../services/strava-sync.service';
import { ShellUiService } from '../../../../services/shell-ui.service';
import { StravaImportComponent } from '../strava-import/strava-import.component';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Empty activity list. `new`: nothing recorded yet, offers every way to add activities;
 * `quiet`: older activities exist, the recent weeks are just empty;
 * `filtered`: the filters hide everything, offers to clear them;
 * `failed`: the list could not be loaded, which says nothing about the account.
 */
@Component({
  selector: 'app-history-empty',
  standalone: true,
  imports: [IconComponent, AsyncPipe, TranslatePipe, StravaImportComponent],
  templateUrl: './history-empty.component.html',
  styleUrl: './history-empty.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryEmptyComponent {
  private readonly shell = inject(ShellUiService);

  readonly kind = input<'new' | 'quiet' | 'filtered' | 'failed'>('new');
  readonly importing = input(false);

  readonly uploadFit = output<void>();
  readonly addManual = output<void>();
  readonly clearFilters = output<void>();
  readonly retry = output<void>();

  readonly stravaStatus$ = inject(StravaSyncService).status$;

  connectStrava(): void {
    this.shell.requestConnectedApps();
  }
}
