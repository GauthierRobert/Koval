import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FeedCommentEntry, ReactionEmoji } from '../../../../../../../services/club.service';
import { KovalMentionInputComponent } from '../../../../../../shared/koval-mention-input/koval-mention-input.component';
import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { KovalMentionTextComponent } from '../../../../../../shared/koval-mention-text/koval-mention-text.component';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { feedTimeAgo } from './feed-time';

interface CommentReplyEvent {
  eventId: string;
  parentCommentId: string;
  content: string;
  mentionUserIds: string[];
}

interface CommentReactionEvent {
  eventId: string;
  commentId: string;
  emoji: ReactionEmoji;
}

@Component({
  selector: 'app-feed-comments-section',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    KovalMentionInputComponent,
    KovalMentionTextComponent,
    FeedReactionBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      data-testid="comments-toggle"
      class="toggle"
      [attr.aria-expanded]="expanded"
      (click)="toggleExpanded($event)"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      @if (commentCount === 0) {
        {{ 'CLUB_FEED.COMMENT_ACTION' | translate }}
      } @else if (commentCount === 1) {
        {{ 'CLUB_FEED.COMMENT_COUNT_ONE' | translate }}
      } @else {
        {{ 'CLUB_FEED.COMMENT_COUNT' | translate: { count: commentCount } }}
      }
    </button>

    @if (expanded) {
      <div class="thread">
        @for (parent of topLevelComments; track parent.id) {
          <div class="thread-item">
            <ng-container
              [ngTemplateOutlet]="commentTpl"
              [ngTemplateOutletContext]="{ c: parent, isReply: false }"
            />

            @for (reply of repliesOf(parent.id); track reply.id) {
              <div class="reply">
                <ng-container
                  [ngTemplateOutlet]="commentTpl"
                  [ngTemplateOutletContext]="{ c: reply, isReply: true }"
                />
              </div>
            }

            @if (replyOpenFor === parent.id) {
              <div class="input-row reply" data-testid="reply-input-row">
                <app-koval-mention-input
                  [clubId]="clubId"
                  [placeholder]="'CLUB_FEED.REPLY_PLACEHOLDER' | translate"
                  [value]="replyText"
                  [resetSignal]="replyResetTick"
                  testId="reply-input"
                  (textChange)="replyText = $event"
                  (mentionsChange)="replyMentionIds = $event"
                  (submitted)="submitReply(parent)"
                />
                <button
                  type="button"
                  data-testid="reply-post-btn"
                  class="btn-secondary small post"
                  [disabled]="!replyText.trim()"
                  (click)="submitReply(parent); $event.stopPropagation()"
                >
                  {{ 'CLUB_FEED.COMMENT_POST' | translate }}
                </button>
              </div>
            }
          </div>
        }

        <div class="input-row">
          <app-koval-mention-input
            [clubId]="clubId"
            [placeholder]="'CLUB_FEED.COMMENT_PLACEHOLDER' | translate"
            [value]="commentText"
            [resetSignal]="commentResetTick"
            testId="comment-input"
            (textChange)="commentText = $event"
            (mentionsChange)="commentMentionIds = $event"
            (submitted)="submitComment()"
          />
          <button
            type="button"
            data-testid="comment-post-btn"
            class="btn-secondary small post"
            [disabled]="!commentText.trim()"
            (click)="submitComment(); $event.stopPropagation()"
          >
            {{ 'CLUB_FEED.COMMENT_POST' | translate }}
          </button>
        </div>
      </div>
    }

    <ng-template #commentTpl let-c="c" let-isReply="isReply">
      <div class="comment" [class.comment--reply]="isReply">
        <span class="avatar" aria-hidden="true">
          @if (c.profilePicture) {
            <img [src]="c.profilePicture" alt="" />
          } @else {
            {{ c.displayName.charAt(0).toUpperCase() }}
          }
        </span>
        <div class="comment-main">
          <div class="bubble">
            <div class="meta">
              <span class="author">{{ c.displayName }}</span>
              <span class="time">{{ timeAgo(c.createdAt) }}</span>
              @if (c.updatedAt) {
                <span class="time">({{ 'CLUB_FEED.EDITED' | translate }})</span>
              }
            </div>
            @if (editingId === c.id) {
              <div class="edit-row">
                <input
                  type="text"
                  [attr.aria-label]="'COMMON.EDIT' | translate"
                  [(ngModel)]="editText"
                  (keydown.enter)="confirmEdit(c)"
                  (keydown.escape)="cancelEdit()"
                  (click)="$event.stopPropagation()"
                />
                <button
                  type="button"
                  class="btn-primary small"
                  [disabled]="!editText.trim() || editText.trim() === c.content"
                  (click)="confirmEdit(c); $event.stopPropagation()"
                >
                  {{ 'COMMON.SAVE' | translate }}
                </button>
                <button
                  type="button"
                  class="btn-ghost small"
                  (click)="cancelEdit(); $event.stopPropagation()"
                >
                  {{ 'COMMON.CANCEL' | translate }}
                </button>
              </div>
            } @else {
              <div class="text">
                <app-koval-mention-text [text]="c.content" [mentions]="c.mentions ?? []" />
              </div>
            }
          </div>
          @if (editingId !== c.id) {
            <div class="actions">
              <app-feed-reaction-bar
                [reactions]="c.reactions"
                [currentUserId]="currentUserId"
                (toggled)="onCommentReact(c, $event)"
              />
              @if (!isReply) {
                <button
                  type="button"
                  data-testid="reply-btn"
                  class="link"
                  (click)="openReply(c); $event.stopPropagation()"
                >
                  {{ 'CLUB_FEED.REPLY' | translate }}
                </button>
              }
              @if (c.userId === currentUserId) {
                <button type="button" class="link" (click)="startEdit(c); $event.stopPropagation()">
                  {{ 'COMMON.EDIT' | translate }}
                </button>
                <button
                  type="button"
                  class="link link--danger"
                  (click)="confirmDelete(c); $event.stopPropagation()"
                >
                  {{ 'COMMON.DELETE' | translate }}
                </button>
              }
            </div>
          }
        </div>
      </div>
    </ng-template>
  `,
  styleUrl: './feed-comments-section.component.css',
})
export class FeedCommentsSectionComponent {
  @Input({ required: true }) clubId!: string;
  @Input() eventId!: string;
  @Input() comments: FeedCommentEntry[] = [];
  @Input() currentUserId: string | null = null;

  @Output() commentSubmitted = new EventEmitter<{
    eventId: string;
    content: string;
    mentionUserIds: string[];
  }>();
  @Output() replySubmitted = new EventEmitter<CommentReplyEvent>();
  @Output() commentEdited = new EventEmitter<{
    eventId: string;
    commentId: string;
    content: string;
  }>();
  @Output() commentDeleted = new EventEmitter<{ eventId: string; commentId: string }>();
  @Output() commentReacted = new EventEmitter<CommentReactionEvent>();

  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);

  expanded = false;
  commentText = '';
  commentMentionIds: string[] = [];
  commentResetTick = 0;
  replyText = '';
  replyMentionIds: string[] = [];
  replyResetTick = 0;
  replyOpenFor: string | null = null;
  editingId: string | null = null;
  editText = '';

  get commentCount(): number {
    return this.comments?.length ?? 0;
  }

  get topLevelComments(): FeedCommentEntry[] {
    return (this.comments ?? []).filter((c) => !c.parentCommentId);
  }

  repliesOf(parentId: string): FeedCommentEntry[] {
    return (this.comments ?? []).filter((c) => c.parentCommentId === parentId);
  }

  toggleExpanded(ev: Event): void {
    ev.stopPropagation();
    this.expanded = !this.expanded;
  }

  submitComment(): void {
    const text = this.commentText.trim();
    if (!text) return;
    this.commentSubmitted.emit({
      eventId: this.eventId,
      content: text,
      mentionUserIds: this.commentMentionIds,
    });
    this.commentText = '';
    this.commentMentionIds = [];
    this.commentResetTick++;
  }

  openReply(c: FeedCommentEntry): void {
    this.replyOpenFor = this.replyOpenFor === c.id ? null : c.id;
    this.replyText = '';
    this.replyMentionIds = [];
    this.replyResetTick++;
  }

  submitReply(parent: FeedCommentEntry): void {
    const text = this.replyText.trim();
    if (!text) return;
    this.replySubmitted.emit({
      eventId: this.eventId,
      parentCommentId: parent.id,
      content: text,
      mentionUserIds: this.replyMentionIds,
    });
    this.replyText = '';
    this.replyMentionIds = [];
    this.replyOpenFor = null;
    this.replyResetTick++;
  }

  onCommentReact(c: FeedCommentEntry, emoji: ReactionEmoji): void {
    this.commentReacted.emit({ eventId: this.eventId, commentId: c.id, emoji });
  }

  startEdit(c: FeedCommentEntry): void {
    this.editingId = c.id;
    this.editText = c.content;
  }

  cancelEdit(): void {
    this.editingId = null;
    this.editText = '';
  }

  confirmEdit(c: FeedCommentEntry): void {
    const text = this.editText.trim();
    if (!text || text === c.content) {
      this.cancelEdit();
      return;
    }
    this.commentEdited.emit({ eventId: this.eventId, commentId: c.id, content: text });
    this.cancelEdit();
  }

  async confirmDelete(c: FeedCommentEntry): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('CLUB_FEED.CONFIRM_DELETE_COMMENT'),
      danger: true,
    });
    if (!confirmed) return;
    this.commentDeleted.emit({ eventId: this.eventId, commentId: c.id });
  }

  timeAgo(dateStr?: string): string {
    return feedTimeAgo(dateStr);
  }
}
