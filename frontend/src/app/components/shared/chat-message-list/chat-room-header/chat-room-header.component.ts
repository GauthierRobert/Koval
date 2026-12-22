import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChatRoomDetail, ChatRoomScope } from '../../../../models/chat.models';
import { IconComponent } from '../../icon/icon.component';

/** Which room is open, and what can be done with it: join, mute, leave. */
@Component({
  selector: 'app-chat-room-header',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './chat-room-header.component.html',
  styleUrl: './chat-room-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'menuOpen.set(false)' },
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

  readonly menuOpen = signal(false);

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

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.update((open) => !open);
  }

  runMenuAction(action: 'join' | 'mute' | 'leave'): void {
    this.menuOpen.set(false);
    if (action === 'join') this.joinRoom.emit();
    else if (action === 'mute') this.toggleMute.emit();
    else this.leaveRoom.emit();
  }
}
