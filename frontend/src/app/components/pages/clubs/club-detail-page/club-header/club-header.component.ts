import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { canManageClub, ClubDetail } from '../../../../../services/club.service';
import { MENU_BELOW_END } from '../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../shared/icon/icon.component';
import { KeepFocusDirective } from '../../../../shared/keep-focus/keep-focus.directive';
import { ClubInviteButtonComponent } from './club-invite-button/club-invite-button.component';

/**
 * Identity of a club and what the visitor can do with it: join, invite (staff) or leave.
 * One line on phones, so the tab below starts near the top of the screen.
 */
@Component({
  selector: 'app-club-header',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ClubInviteButtonComponent,
    IconComponent,
    KeepFocusDirective,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './club-header.component.html',
  styleUrl: './club-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubHeaderComponent {
  readonly club = input.required<ClubDetail>();
  readonly joining = input(false);
  readonly leaving = input(false);

  readonly join = output<void>();
  readonly leave = output<void>();

  readonly menuPositions = MENU_BELOW_END;

  canInvite(): boolean {
    return canManageClub(this.club().currentMemberRole);
  }

  isPending(): boolean {
    return this.club().currentMembershipStatus === 'PENDING';
  }
}
