import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { ChatRoomDetail, ChatRoomScope } from '../../../../models/chat.models';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { IconComponent } from '../../icon/icon.component';

/** Which room is open, and what can be done with it: join, mute, leave. */
@Component({
  selector: 'app-chat-room-header',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, IconComponent, TranslatePipe],
  templateUrl: './chat-room-header.component.html',
  styleUrl: './chat-room-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRoomHeaderComponent {
  readonly room = input.required<ChatRoomDetail>();
  readonly clubName = input<string | null>();
  readonly clubLogoUrl = input<string | null>();
  readonly scope = input<ChatRoomScope>();
  readonly showBackButton = input(false);

  readonly backClick = output<void>();
  readonly joinRoom = output<void>();
  readonly leaveRoom = output<void>();
  readonly toggleMute = output<void>();

  readonly menuPositions = MENU_BELOW_END;

  readonly scopeIcon = computed(() => {
    if (this.scope() === 'GROUP') return 'group';
    if (this.scope() === 'OBJECTIVE') return 'objective';
    return 'club';
  });

  private readonly isClubRoom = computed(() => (this.scope() ?? 'CLUB') === 'CLUB');

  /** Group and race-goal rooms show their scope icon; only the club-wide room uses the club mark. */
  readonly clubInitial = computed(() =>
    this.isClubRoom() ? (this.clubName() ?? '').trim().charAt(0).toUpperCase() : '',
  );
  readonly showClubLogo = computed(() => !!this.clubLogoUrl() && this.isClubRoom());
}
