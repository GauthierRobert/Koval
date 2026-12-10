import { TranslatePipe } from '@ngx-translate/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnInit,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ChatApiService } from '../../../services/chat-api.service';
import { ChatRoomCacheService } from '../../../services/chat-room-cache.service';
import { ChatSseService } from '../../../services/chat-sse.service';
import { ChatMessage, ChatRoomDetail, ChatRoomScope } from '../../../models/chat.models';
import { ChatMessageListComponent } from '../chat-message-list/chat-message-list.component';
import { ChatMessageEdit } from '../chat-message-list/chat-composer/chat-composer.component';

/**
 * Self-contained embedded chat with **isolated** state (no singleton dependency).
 * Resolves the chat room from a parent entity scope, then delegates all rendering
 * to the shared {@link ChatMessageListComponent}.
 */
@Component({
  selector: 'app-embedded-chat',
  standalone: true,
  imports: [TranslatePipe, CommonModule, ChatMessageListComponent],
  template: `
    @let room = roomDetail();
    @if (loading()) {
      <div class="embedded-loading">{{ 'CHAT.LOADING' | translate }}</div>
    } @else if (!room) {
      <div class="embedded-loading">{{ 'CHAT.UNAVAILABLE' | translate }}</div>
    } @else {
      <app-chat-message-list
        #messageList
        [messages]="messages()"
        [roomDetail]="room"
        [showHeader]="showHeader"
        [loadingOlder]="loadingOlder()"
        [sending]="sending()"
        [currentUserId]="authService.currentUser?.id ?? null"
        [clubName]="clubName"
        [clubLogoUrl]="clubLogoUrl"
        [scope]="scope"
        [showBackButton]="showBackButton"
        (sendMessage)="onSend($event)"
        (deleteMsg)="onDelete($event)"
        (editMsg)="onEdit($event)"
        (scrolledNearTop)="onLoadOlder()"
        (joinRoom)="api.joinRoom(room!.id).subscribe()"
        (leaveRoom)="api.leaveRoom(room!.id).subscribe()"
        (toggleMute)="api.setMuted(room!.id, !room!.currentUserMuted).subscribe()"
        (backClick)="backClick.emit()"
      />
    }
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 480px;
      }
      .embedded-loading {
        padding: var(--space-lg);
        color: var(--text-muted);
        text-align: center;
        font-size: var(--text-base);
        margin: auto;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmbeddedChatComponent implements OnInit, OnChanges {
  @Input({ required: true }) scope!: ChatRoomScope;
  /** Parent club; empty for a DIRECT room. */
  @Input() clubId = '';
  /** Scope reference; for a DIRECT room, the id of the other user. */
  @Input() refId?: string;
  @Input() title?: string;
  @Input() showHeader = false;
  @Input() clubName?: string | null;
  @Input() clubLogoUrl?: string | null;
  @Input() showBackButton = false;

  @Output() backClick = new EventEmitter<void>();

  @ViewChild('messageList') private messageList?: ChatMessageListComponent;

  readonly api = inject(ChatApiService);
  readonly authService = inject(AuthService);
  private readonly sse = inject(ChatSseService);
  private readonly cache = inject(ChatRoomCacheService);

  readonly roomDetail = signal<ChatRoomDetail | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  readonly loading = signal(true);
  readonly sending = signal(false);
  readonly loadingOlder = signal(false);
  private hasMoreOlder = true;
  private roomId: string | null = null;
  private cacheKey: string | null = null;
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.resolveRoom();
    this.sse.onChatMessage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((msg) => this.handleIncomingMessage(msg));
    this.sse.onChatMessageUpdated$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((msg) => this.applyUpdate(msg));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (
      (changes['scope'] || changes['clubId'] || changes['refId'] || changes['title']) &&
      this.scope &&
      (this.clubId || (this.scope === 'DIRECT' && this.refId))
    ) {
      this.resolveRoom();
    }
  }

  onEdit(edit: ChatMessageEdit): void {
    this.api.editMessage(edit.messageId, edit.content).subscribe({
      next: (msg) => this.applyUpdate(msg),
    });
  }

  onSend(text: string): void {
    if (!this.roomId) return;
    this.sending.set(true);
    const key = this.cacheKey;
    this.api.postMessage(this.roomId, text).subscribe({
      next: (msg) => {
        if (!this.messages().some((m) => m.id === msg.id)) {
          this.messages.update((messages) => [...messages, msg]);
          if (key) this.cache.appendMessage(key, msg);
          this.messageList?.scrollToBottomIfNeeded();
        }
        this.sending.set(false);
      },
      error: () => this.sending.set(false),
    });
  }

  onDelete(messageId: string): void {
    const key = this.cacheKey;
    this.api.deleteMessage(messageId).subscribe({
      next: () => {
        this.messages.update((messages) =>
          messages.map((m) => (m.id === messageId ? { ...m, deleted: true, content: '' } : m)),
        );
        if (key) this.cache.updateMessage(key, messageId, { deleted: true, content: '' });
      },
    });
  }

  onLoadOlder(): void {
    const messages = this.messages();
    if (this.loadingOlder() || !this.hasMoreOlder || !this.roomId || messages.length === 0) return;
    this.loadingOlder.set(true);
    const prevDistFromBottom = this.messageList?.distanceFromBottom ?? 0;
    const key = this.cacheKey;
    this.api.getMessages(this.roomId, messages[0].createdAt).subscribe({
      next: (older) => {
        if (older.length === 0) {
          this.hasMoreOlder = false;
          this.loadingOlder.set(false);
          return;
        }
        this.messages.update((current) => [...older, ...current]);
        if (key) this.cache.prependMessages(key, older);
        this.messageList?.preserveScrollAfterPrepend(prevDistFromBottom, () =>
          this.loadingOlder.set(false),
        );
      },
      error: () => this.loadingOlder.set(false),
    });
  }

  private handleIncomingMessage(msg: ChatMessage): void {
    if (msg.roomId !== this.roomId) return;
    if (this.messages().some((m) => m.id === msg.id)) return;
    this.messages.update((messages) => [...messages, msg]);
    if (this.cacheKey) this.cache.appendMessage(this.cacheKey, msg);
    this.messageList?.scrollToBottomIfNeeded();
  }

  /** Replace a known message with its edited/deleted state (own action or SSE). */
  private applyUpdate(msg: ChatMessage): void {
    if (msg.roomId !== this.roomId || !this.messages().some((m) => m.id === msg.id)) return;
    this.messages.update((messages) => messages.map((m) => (m.id === msg.id ? msg : m)));
    if (this.cacheKey) this.cache.updateMessage(this.cacheKey, msg.id, msg);
  }

  private resolveRoom(): void {
    const key = ChatRoomCacheService.keyFor(this.scope, this.clubId, this.refId, this.title);
    this.cacheKey = key;
    this.hasMoreOlder = true;

    const cached = this.cache.get(key);
    if (cached) {
      this.roomId = cached.detail.id;
      this.roomDetail.set(cached.detail);
      this.messages.set(cached.messages);
      this.loading.set(false);
      requestAnimationFrame(() => this.messageList?.scrollToBottomIfNeeded());
      return;
    }

    this.loading.set(true);
    this.roomId = null;
    this.messages.set([]);
    this.roomDetail.set(null);

    // Fast path: if we previously resolved this scope to a roomId, skip the expensive
    // by-parent endpoint and fetch detail + messages in parallel. Falls back to
    // by-parent on any error (stale id, room deleted, lost membership, …).
    const persistedRoomId = this.cache.getPersistedRoomId(key);
    if (persistedRoomId) {
      forkJoin({
        detail: this.api.getRoom(persistedRoomId),
        messages: this.api.getMessages(persistedRoomId),
      }).subscribe({
        next: ({ detail, messages }) => {
          if (this.cacheKey !== key) return;
          this.roomId = detail.id;
          this.roomDetail.set(detail);
          this.messages.set(messages);
          this.loading.set(false);
          this.cache.set(key, { detail, messages });
          requestAnimationFrame(() => this.messageList?.scrollToBottomIfNeeded());
        },
        error: () => {
          if (this.cacheKey !== key) return;
          this.cache.clearPersistedRoomId(key);
          this.fetchByParent(key);
        },
      });
      return;
    }

    this.fetchByParent(key);
  }

  private fetchByParent(key: string): void {
    const room$ =
      this.scope === 'DIRECT' && this.refId
        ? this.api.createDirect(this.refId)
        : this.api.findByParent(this.scope, this.clubId, this.refId, this.title);
    room$.subscribe({
      next: (detail) => {
        if (this.cacheKey !== key) return;
        this.roomId = detail.id;
        this.roomDetail.set(detail);
        this.loading.set(false);
        this.cache.setDetail(key, detail);
        this.api.getMessages(detail.id).subscribe({
          next: (msgs) => {
            if (this.cacheKey !== key) return;
            this.messages.set(msgs);
            this.cache.set(key, { detail, messages: msgs });
            requestAnimationFrame(() => this.messageList?.scrollToBottomIfNeeded());
          },
        });
      },
      error: () => {
        if (this.cacheKey !== key) return;
        this.loading.set(false);
      },
    });
  }
}
