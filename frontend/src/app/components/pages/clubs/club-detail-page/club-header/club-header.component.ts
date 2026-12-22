import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { canManageClub, ClubDetail, ClubInviteCode } from '../../../../../services/club.service';
import { ErrorToastService } from '../../../../../services/error-toast.service';
import { MENU_BELOW_END } from '../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../shared/icon/icon.component';

/**
 * Identity of a club and what the visitor can do with it: join, invite (staff) or leave.
 * One line on phones, so the tab below starts near the top of the screen.
 */
@Component({
  selector: 'app-club-header',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, IconComponent, RouterLink, TranslatePipe],
  templateUrl: './club-header.component.html',
  styleUrl: './club-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubHeaderComponent {
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);

  readonly club = input.required<ClubDetail>();
  /** The club-wide invite code, when the visitor may share it. */
  readonly inviteCode = input<ClubInviteCode | null>(null);
  readonly joining = input(false);
  readonly leaving = input(false);

  readonly join = output<void>();
  readonly leave = output<void>();

  readonly menuPositions = MENU_BELOW_END;
  readonly copied = signal(false);

  canInvite(): boolean {
    return canManageClub(this.club().currentMemberRole);
  }

  isPending(): boolean {
    return this.club().currentMembershipStatus === 'PENDING';
  }

  /** Phones open their share sheet; elsewhere the link goes to the clipboard. */
  async shareInvite(code: string): Promise<void> {
    const url = `${window.location.origin}/clubs/join/${code}`;
    const onTouch = window.matchMedia('(pointer: coarse)').matches;
    if (onTouch && typeof navigator.share === 'function') {
      await navigator.share({ title: this.club().name, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
    this.toasts.show(this.translate.instant('CLUB_DETAIL.INVITE_COPIED_TOAST'), 'success', 3000);
  }
}
