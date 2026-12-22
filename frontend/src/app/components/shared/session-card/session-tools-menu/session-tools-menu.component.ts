import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { IconComponent } from '../../icon/icon.component';

/** What the organiser can do with a club session: edit, duplicate, cancel (or delete it). */
@Component({
  selector: 'app-session-tools-menu',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, IconComponent, TranslatePipe],
  templateUrl: './session-tools-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionToolsMenuComponent {
  readonly title = input.required<string>();
  readonly cancelled = input(false);
  readonly copying = input(false);
  readonly edit = output<void>();
  readonly duplicate = output<void>();
  readonly remove = output<void>();
  readonly menuPositions = MENU_BELOW_END;
}
