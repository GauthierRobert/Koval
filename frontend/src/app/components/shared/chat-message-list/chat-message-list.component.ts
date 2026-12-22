import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { uiLocale } from '../../../utils/locale.util';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ScrollingModule, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { ScrollingModule as ExperimentalScrollingModule } from '@angular/cdk-experimental/scrolling';
import { ChatMessage, ChatRoomDetail, ChatRoomScope } from '../../../models/chat.models';
import { isGroupStart, isNewDay, formatChatDate } from '../../../utils/chat-message.utils';

import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { KeepFocusDirective } from '../keep-focus/keep-focus.directive';
import { IconComponent } from '../icon/icon.component';
import { ChatRoomHeaderComponent } from './chat-room-header/chat-room-header.component';
import { ChatComposerComponent, ChatMessageEdit } from './chat-composer/chat-composer.component';
import { TimeOfDayPipe } from '../format/when.pipes';

/** A message on its way, and the messages that were there before it. */
interface SentMessage {
  text: string;
  roomId: string | undefined;
  known: Set<string>;
}

/**
 * Pure presentational component that renders a chat message list with composer.
 *
 * All data flows in via @Input; all user actions flow out via @Output.
 * The message list is virtualized via the CDK autosize strategy so the DOM
 * cost stays bounded for long histories. Smart auto-scroll and infinite-scroll
 * detection are handled internally against the virtual viewport.
 */
@Component({
  selector: 'app-chat-message-list',
  standalone: true,
  imports: [
    IconComponent,
    KeepFocusDirective,
    TranslatePipe,
    CommonModule,
    ChatComposerComponent,
    ChatRoomHeaderComponent,
    ScrollingModule,
    ExperimentalScrollingModule,
    TimeOfDayPipe,
  ],
  templateUrl: './chat-message-list.component.html',
  styleUrl: './chat-message-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMessageListComponent implements OnChanges {
  @Input() messages: ChatMessage[] = [];
  @Input() roomDetail: ChatRoomDetail | null = null;
  @Input() showHeader = true;
  @Input() loadingOlder = false;
  @Input() sending = false;
  @Input() currentUserId: string | null = null;
  @Input() clubName?: string | null;
  @Input() clubLogoUrl?: string | null;
  @Input() scope?: ChatRoomScope;
  @Input() showBackButton = false;

  @Output() sendMessage = new EventEmitter<string>();
  @Output() deleteMsg = new EventEmitter<string>();
  @Output() editMsg = new EventEmitter<ChatMessageEdit>();
  @Output() scrolledNearTop = new EventEmitter<void>();
  @Output() joinRoom = new EventEmitter<void>();
  @Output() leaveRoom = new EventEmitter<void>();
  @Output() toggleMute = new EventEmitter<void>();
  @Output() backClick = new EventEmitter<void>();

  @ViewChild(ChatComposerComponent) private composer?: ChatComposerComponent;
  @ViewChild('viewport') private viewport?: CdkVirtualScrollViewport;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  /** Own message being edited in the composer, if any. */
  editing: ChatMessage | null = null;
  private nearBottom = true;
  private sent: SentMessage | null = null;
  private prevScrollTop = 0;

  private static readonly SCROLL_BOTTOM_THRESHOLD = 80;
  private static readonly SCROLL_TOP_THRESHOLD = 60;

  // --- Exposed to template ---

  readonly isGroupStart = isGroupStart;
  readonly isNewDay = isNewDay;
  formatChatDate(isoDate: string): string {
    return formatChatDate(
      isoDate,
      {
        today: this.translate.instant('CHAT.DATE_TODAY'),
        yesterday: this.translate.instant('CHAT.DATE_YESTERDAY'),
      },
      uiLocale(),
    );
  }

  trackById = (_index: number, msg: ChatMessage): string => msg.id;

  isOwn(msg: ChatMessage): boolean {
    return msg.senderId === this.currentUserId;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sending'] && !this.sending && this.sent) this.checkArrived(this.sent);
  }

  /** The parent only says that sending is over. No new message with that text: it failed. */
  private checkArrived({ text, roomId, known }: SentMessage): void {
    this.sent = null;
    if (this.roomDetail?.id !== roomId) return;
    const arrived = this.messages.some(
      (m) => this.isOwn(m) && m.content === text && !known.has(m.id),
    );
    if (!arrived) this.composer?.giveBack(text);
  }

  onSend(text: string): void {
    this.sent = {
      text,
      roomId: this.roomDetail?.id,
      known: new Set(this.messages.map((m) => m.id)),
    };
    this.sendMessage.emit(text);
    this.nearBottom = true;
    requestAnimationFrame(() => this.scrollToBottom());
  }

  /** Names the message in the labels of its buttons. */
  excerpt(msg: ChatMessage): string {
    return msg.content.length > 40 ? `${msg.content.slice(0, 40)}…` : msg.content;
  }

  /** The bin sits next to "edit" and a deleted message does not come back. */
  async askDelete(msg: ChatMessage): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CHAT.DELETE_CONFIRM_TITLE'),
      message: this.translate.instant('CHAT.DELETE_CONFIRM_TEXT'),
      confirmLabel: this.translate.instant('CHAT.DELETE_TITLE'),
      danger: true,
    });
    if (confirmed) this.deleteMsg.emit(msg.id);
  }

  async askLeave(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CHAT.LEAVE_CONFIRM_TITLE'),
      message: this.translate.instant('CHAT.LEAVE_CONFIRM_TEXT'),
      confirmLabel: this.translate.instant('CHAT.LEAVE'),
      danger: true,
    });
    if (confirmed) this.leaveRoom.emit();
  }

  startEdit(msg: ChatMessage): void {
    this.editing = msg;
    this.cdr.markForCheck();
  }

  onSaveEdit(edit: ChatMessageEdit): void {
    this.editMsg.emit(edit);
    this.cancelEdit();
  }

  cancelEdit(): void {
    this.editing = null;
    this.cdr.markForCheck();
  }

  onScroll(): void {
    const viewport = this.viewport;
    if (!viewport) return;
    const distanceFromBottom = viewport.measureScrollOffset('bottom');
    const distanceFromTop = viewport.measureScrollOffset('top');
    this.nearBottom = distanceFromBottom < ChatMessageListComponent.SCROLL_BOTTOM_THRESHOLD;
    const scrolledUp = distanceFromTop < this.prevScrollTop;
    this.prevScrollTop = distanceFromTop;
    if (
      scrolledUp &&
      distanceFromTop < ChatMessageListComponent.SCROLL_TOP_THRESHOLD &&
      !this.loadingOlder &&
      this.messages.length > 0
    ) {
      this.scrolledNearTop.emit();
    }
  }

  /** Called by parent after messages change to auto-scroll if user was at bottom. */
  scrollToBottomIfNeeded(): void {
    if (this.nearBottom) requestAnimationFrame(() => this.scrollToBottom());
  }

  /**
   * Preserve scroll position after older messages are prepended.
   * Anchors to distance-from-bottom (which doesn't change on prepend).
   * Calls onComplete after the scroll has been applied so callers can
   * safely re-enable load-older without racing the scroll event.
   */
  preserveScrollAfterPrepend(prevDistanceFromBottom: number, onComplete?: () => void): void {
    const viewport = this.viewport;
    if (!viewport) {
      onComplete?.();
      return;
    }
    requestAnimationFrame(() => {
      viewport.checkViewportSize();
      requestAnimationFrame(() => {
        const el = viewport.elementRef.nativeElement;
        const target = Math.max(0, el.scrollHeight - el.clientHeight - prevDistanceFromBottom);
        viewport.scrollToOffset(target);
        this.prevScrollTop = target;
        requestAnimationFrame(() => onComplete?.());
      });
    });
  }

  get distanceFromBottom(): number {
    return this.viewport?.measureScrollOffset('bottom') ?? 0;
  }

  private scrollToBottom(): void {
    const viewport = this.viewport;
    if (!viewport) return;
    viewport.scrollTo({ bottom: 0 });
    requestAnimationFrame(() => {
      this.prevScrollTop = viewport.measureScrollOffset('top');
    });
  }
}
