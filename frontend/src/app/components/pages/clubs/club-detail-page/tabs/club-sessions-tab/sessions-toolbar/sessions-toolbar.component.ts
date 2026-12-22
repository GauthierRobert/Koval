import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { MENU_BELOW_END } from '../../../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

export type CreateSessionMode = 'single' | 'recurring';

/**
 * Top of the sessions tab: the displayed week, previous / today / next, and "New session".
 * Coaches choose between a one-off and a weekly session; members go straight to the form.
 */
@Component({
  selector: 'app-sessions-toolbar',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, TranslatePipe, IconComponent],
  templateUrl: './sessions-toolbar.component.html',
  styleUrl: './sessions-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsToolbarComponent {
  readonly weekLabel = input.required<string>();
  /** Null while the week is loading and when it could not be loaded. */
  readonly sessionCount = input<number | null>(0);
  readonly isCurrentWeek = input(false);
  readonly canCreateSingle = input(false);
  readonly canCreateRecurring = input(false);

  readonly prevWeek = output<void>();
  readonly nextWeek = output<void>();
  readonly goToday = output<void>();
  readonly create = output<CreateSessionMode>();

  readonly menuPositions = MENU_BELOW_END;
}
