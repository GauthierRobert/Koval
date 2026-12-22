import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from '../../../../../../services/auth.service';
import { ClubService } from '../../../../../../services/club.service';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { ChatApiService, RoomMembershipChange } from '../../../../../../services/chat-api.service';
import { ChatRoomCacheService } from '../../../../../../services/chat-room-cache.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { ChatSseService } from '../../../../../../services/chat-sse.service';
import { ChatTarget, chatTargets, clubRoom, withMessage } from './chat-targets';
import { hasLeftRoom, rememberLeftRoom } from './left-rooms';
import { FitRemainingHeightDirective } from './fit-remaining-height.directive';
import { LoadErrorComponent } from '../../../../../shared/load-error/load-error.component';
import { EmbeddedChatComponent } from '../../../../../shared/embedded-chat/embedded-chat.component';
import { ChatMessage, ChatRoomSummary } from '../../../../../../models/chat.models';
import { IconComponent } from '../../../../../shared/icon/icon.component';

/**
 * Hub for every chat surface attached to a club:
 * - the CLUB-wide room (always present)
 * - one GROUP room per club group the current user belongs to
 * - one OBJECTIVE room per club race goal the current user is engaged in
 */
@Component({
  selector: 'app-club-chat-tab',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TranslatePipe,
    EmbeddedChatComponent,
    LoadErrorComponent,
    FitRemainingHeightDirective,
  ],
  templateUrl: './club-chat-tab.component.html',
  styleUrl: './club-chat-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubChatTabComponent implements OnInit, OnChanges, OnDestroy {
  @Input({ required: true }) clubId!: string;
  @Output() viewChange = new EventEmitter<'list' | 'chat'>();

  private readonly authService = inject(AuthService);
  private readonly clubService = inject(ClubService);
  private readonly clubFeedService = inject(ClubFeedService);
  private readonly chatApi = inject(ChatApiService);
  private readonly chatSse = inject(ChatSseService);
  private readonly roomCache = inject(ChatRoomCacheService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  readonly currentUserId$ = this.authService.user$.pipe(map((u) => u?.id ?? null));

  readonly club$ = this.clubService.selectedClub$;
  private readonly club = toSignal(this.club$);

  // Local rooms list, populated only on tab mount. Used to render
  // last-message previews on the chat target list — no global state.
  private readonly roomsSubject = new BehaviorSubject<ChatRoomSummary[]>([]);
  readonly rooms$ = this.roomsSubject.asObservable();

  readonly targets$ = combineLatest([
    this.authService.user$,
    this.clubService.groups$,
    this.clubFeedService.raceGoals$,
    this.rooms$,
  ]).pipe(
    map(([user, groups, raceGoals, rooms]) =>
      chatTargets(this.clubId, user?.id ?? null, groups, raceGoals, rooms),
    ),
  );

  /** A room list missing the group or goal rooms must say so, not look complete. */
  private readonly roomsPhases$ = combineLatest([
    this.clubService.groupsPhase$,
    this.clubFeedService.raceGoalsPhase$,
  ]);
  readonly roomsMissing$ = this.roomsPhases$.pipe(map((phases) => phases.includes('failed')));
  /** Only then is a single room really the only one. */
  readonly roomsReady$ = this.roomsPhases$.pipe(
    map((phases) => phases.every((phase) => phase === 'ready')),
  );

  readonly selected = signal<ChatTarget | null>(null);
  /** Name of the room that was just left; nothing is open until another one is picked. */
  readonly leftRoom = signal<string | null>(null);
  readonly view = signal<'list' | 'chat'>('list');
  private destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  ngOnInit(): void {
    this.loadTargets();
    this.openDefault();

    // Open the SSE stream for this chat-tab visit and fetch the rooms list
    // once. The stream is shut down in ngOnDestroy when the user leaves the tab.
    this.chatSse.connect();

    this.chatApi
      .getRooms()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rooms) => this.roomsSubject.next(rooms),
        error: () => this.roomsSubject.next([]),
      });

    this.chatSse.onChatMessage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((msg) => this.handleIncomingMessage(msg));

    this.chatApi.membershipChanged$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((change) => this.onMembershipChanged(change));

    this.targets$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((targets) => {
      // Opening a room is joining it: never do that for somebody who just left.
      if (this.leftRoom()) return;
      const selected = this.selected();
      const stillExists = selected && targets.some((t) => t.key === selected.key);
      if (!stillExists) this.selected.set(targets[0] ?? this.defaultTarget());
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clubId'] && !changes['clubId'].firstChange) {
      this.loadTargets();
      this.openDefault();
      this.setView('list');
    }
  }

  ngOnDestroy(): void {
    // takeUntilDestroyed drops subscriptions before this fires; just close the
    // underlying SSE stream and cancel its reconnect timer.
    this.chatSse.disconnect();
  }

  /** The club's own room, unless this member left it: then they pick a room themselves. */
  private openDefault(): void {
    const room = this.defaultTarget();
    const left = hasLeftRoom(this.authService.currentUser?.id, room.key);
    this.leftRoom.set(left ? this.nameOf(room) : null);
    this.selected.set(left ? null : room);
  }

  private rememberLeft(room: ChatTarget, left: boolean): void {
    rememberLeftRoom(this.authService.currentUser?.id, room.key, left);
  }

  loadTargets(): void {
    this.clubService.loadGroups(this.clubId);
    this.clubFeedService.loadRaceGoals(this.clubId);
  }

  selectTarget(target: ChatTarget): void {
    this.rememberLeft(target, false);
    this.leftRoom.set(null);
    this.selected.set(target);
    this.setView('chat');
  }

  backToList(): void {
    this.setView('list');
  }

  /**
   * The room closes, and only picking it again opens it: the server gives a member of the club
   * their place back as soon as they open the chat.
   */
  private onMembershipChanged({ roomId, ...change }: RoomMembershipChange): void {
    if (change.currentUserIsMember !== false) {
      this.roomCache.patchRoom(roomId, change);
      if (change.currentUserMuted !== undefined) {
        this.say(change.currentUserMuted ? 'CHAT.MUTED_DONE' : 'CHAT.UNMUTED_DONE');
      }
      return;
    }
    this.roomCache.forgetRoom(roomId);
    this.roomsSubject.next(this.roomsSubject.value.filter((room) => room.id !== roomId));
    const left = this.selected();
    if (!left) return;
    const name = this.nameOf(left);
    this.rememberLeft(left, true);
    this.say('CHAT.LEFT_DONE', { name });
    this.leftRoom.set(name);
    this.selected.set(null);
    this.view.set('list');
    this.viewChange.emit('list');
    afterNextRender(() => this.focusRow(left.key), { injector: this.injector });
  }

  private say(key: string, params?: object): void {
    this.toasts.show(this.translate.instant(key, params), 'success', 4000);
  }

  private nameOf(target: ChatTarget): string {
    const club = target.badge === 'CLUB' && this.club()?.name;
    return club || target.title;
  }

  private focusRow(key: string): void {
    const rows = Array.from(this.host.querySelectorAll<HTMLElement>('.room-row'));
    rows.find((row) => row.dataset['room'] === key)?.focus();
  }

  private setView(view: 'list' | 'chat'): void {
    if (this.view() === view) return;
    this.view.set(view);
    this.viewChange.emit(view);
    afterNextRender(() => this.followView(view), { injector: this.injector });
  }

  /** Phones show the rooms or the room, never both: the focus goes along. */
  private followView(view: 'list' | 'chat'): void {
    const rooms = this.host.querySelector('.rooms');
    const roomsShown = !!rooms && rooms.getClientRects().length > 0;
    if (roomsShown !== (view === 'list')) return;
    const target = view === 'chat' ? '.conversation' : '.room-row.is-active';
    this.host.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }

  trackByKey(_index: number, target: ChatTarget): string {
    return target.key;
  }

  private defaultTarget(): ChatTarget {
    return clubRoom(this.clubId);
  }

  /** Keep last-message previews live while the chat tab is open. */
  private handleIncomingMessage(msg: ChatMessage): void {
    const next = withMessage(this.roomsSubject.value, msg);
    if (next) this.roomsSubject.next(next);
  }
}
