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
import {
  AnnouncementAttachmentResponse,
  ClubFeedEventResponse,
  ReactionEmoji,
} from '../../../../../../../services/club.service';
import { KovalImageComponent } from '../../../../../../shared/koval-image/koval-image.component';
import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { KovalMentionTextComponent } from '../../../../../../shared/koval-mention-text/koval-mention-text.component';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { FeedCommentsSectionComponent } from './feed-comments-section.component';
import { feedTimeAgo } from './feed-time';

@Component({
  selector: 'app-feed-announcement-card',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    KovalImageComponent,
    KovalMentionTextComponent,
    FeedReactionBarComponent,
    FeedCommentsSectionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article data-testid="feed-event" class="fc">
      <header class="fc-head">
        <span class="fc-avatar" aria-hidden="true">
          @if (event.authorProfilePicture) {
            <img [src]="event.authorProfilePicture" alt="" />
          } @else {
            {{ event.authorName?.charAt(0)?.toUpperCase() }}
          }
        </span>
        <div class="fc-who">
          <span class="fc-name">{{ event.authorName }}</span>
          <span class="fc-sub">{{ 'CLUB_FEED.ANNOUNCEMENT' | translate }}</span>
        </div>
        @if (isAuthor && !isEditing) {
          <div class="fc-menu">
            <button type="button" (click)="startEdit()">{{ 'COMMON.EDIT' | translate }}</button>
            <button type="button" class="danger" (click)="onDelete()">
              {{ 'COMMON.DELETE' | translate }}
            </button>
          </div>
        }
        <time class="fc-time" [attr.datetime]="event.createdAt">{{
          timeAgo(event.createdAt)
        }}</time>
      </header>

      @if (isEditing) {
        <div class="edit">
          <textarea
            [attr.aria-label]="'COMMON.EDIT' | translate"
            [(ngModel)]="editText"
            (keydown.escape)="cancelEdit()"
            rows="4"
          ></textarea>
          <div class="edit-actions">
            <button type="button" class="btn-ghost small" (click)="cancelEdit()">
              {{ 'COMMON.CANCEL' | translate }}
            </button>
            <button
              type="button"
              class="btn-primary small"
              [disabled]="!editText.trim() || editText.trim() === event.announcementContent"
              (click)="confirmEdit()"
            >
              {{ 'COMMON.SAVE' | translate }}
            </button>
          </div>
        </div>
      } @else {
        <div class="fc-text">
          <app-koval-mention-text
            [text]="event.announcementContent ?? ''"
            [mentions]="event.mentionRefs ?? []"
          />
          @if (event.updatedAt && event.updatedAt !== event.createdAt) {
            <span class="fc-edited">({{ 'CLUB_FEED.EDITED' | translate }})</span>
          }
        </div>

        @if (imageAttachments().length > 0) {
          <div class="images" [class.images--single]="imageAttachments().length === 1">
            @for (a of imageAttachments(); track a.id) {
              <a
                class="image-link"
                [href]="a.file?.originalUrl"
                target="_blank"
                rel="noopener"
                [attr.aria-label]="a.file?.originalFileName || ''"
              >
                <koval-image
                  [media]="a.file"
                  size="medium"
                  [alt]="a.file?.originalFileName || ''"
                />
              </a>
            }
          </div>
        }

        @if (fileAttachments().length > 0) {
          <ul class="files">
            @for (a of fileAttachments(); track a.id) {
              <li>
                <a
                  class="file"
                  [href]="a.file?.originalUrl"
                  target="_blank"
                  rel="noopener"
                  [download]="a.file?.originalFileName || ''"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span class="file-name" [title]="a.file?.originalFileName || ''">
                    {{ a.file?.originalFileName || ('CLUB_FEED.DOWNLOAD' | translate) }}
                  </span>
                  <span class="file-meta"
                    >{{ shortType(a.file?.contentType) }} ·
                    {{ formatBytes(a.file?.sizeBytes) }}</span
                  >
                  <svg
                    class="file-dl"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                </a>
              </li>
            }
          </ul>
        }
      }

      <footer class="fc-foot">
        <app-feed-reaction-bar
          [reactions]="event.reactions"
          [currentUserId]="currentUserId"
          (toggled)="reacted.emit({ eventId: event.id, emoji: $event })"
        />
        <app-feed-comments-section
          [clubId]="clubId"
          [eventId]="event.id"
          [comments]="event.comments ?? []"
          [currentUserId]="currentUserId"
          (commentSubmitted)="commentSubmitted.emit($event)"
          (replySubmitted)="replySubmitted.emit($event)"
          (commentEdited)="commentEdited.emit($event)"
          (commentDeleted)="commentDeleted.emit($event)"
          (commentReacted)="commentReacted.emit($event)"
        />
      </footer>
    </article>
  `,
  styleUrls: ['./feed-card.css'],
  styles: `
    .edit {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .edit textarea {
      width: 100%;
      box-sizing: border-box;
      resize: vertical;
    }
    .edit-actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-sm);
    }
    .images {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .images--single {
      grid-template-columns: 1fr;
    }
    .image-link {
      display: block;
      border-radius: var(--radius-md);
      overflow: hidden;
      line-height: 0;
    }
    .image-link koval-image {
      display: block;
    }
    .files {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .file {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-md);
      color: var(--text-muted);
      text-decoration: none;
      transition: border-color var(--transition-fast);
    }
    .file:hover {
      border-color: var(--overlay-25);
      color: var(--text-color);
    }
    .file-name {
      flex: 1;
      min-width: 0;
      font-size: var(--text-base);
      font-weight: var(--weight-medium);
      color: var(--text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .file-meta {
      flex-shrink: 0;
      font-size: var(--text-sm);
      color: var(--text-dim);
    }
    .file-dl {
      flex-shrink: 0;
    }
  `,
})
export class FeedAnnouncementCardComponent {
  @Input({ required: true }) clubId!: string;
  @Input() event!: ClubFeedEventResponse;
  @Input() currentUserId: string | null = null;

  @Output() commentSubmitted = new EventEmitter<{
    eventId: string;
    content: string;
    mentionUserIds: string[];
  }>();
  @Output() replySubmitted = new EventEmitter<{
    eventId: string;
    parentCommentId: string;
    content: string;
    mentionUserIds: string[];
  }>();
  @Output() commentEdited = new EventEmitter<{
    eventId: string;
    commentId: string;
    content: string;
  }>();
  @Output() commentDeleted = new EventEmitter<{ eventId: string; commentId: string }>();
  @Output() commentReacted = new EventEmitter<{
    eventId: string;
    commentId: string;
    emoji: ReactionEmoji;
  }>();
  @Output() reacted = new EventEmitter<{ eventId: string; emoji: ReactionEmoji }>();
  @Output() announcementEdited = new EventEmitter<{
    eventId: string;
    content: string;
    mediaIds: string[];
  }>();
  @Output() announcementDeleted = new EventEmitter<string>();

  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);

  isEditing = false;
  editText = '';

  get isAuthor(): boolean {
    return !!this.currentUserId && this.event.authorId === this.currentUserId;
  }

  startEdit(): void {
    this.editText = this.event.announcementContent ?? '';
    this.isEditing = true;
  }

  cancelEdit(): void {
    this.isEditing = false;
    this.editText = '';
  }

  confirmEdit(): void {
    const content = this.editText.trim();
    if (!content || content === this.event.announcementContent) {
      this.cancelEdit();
      return;
    }
    const mediaIds = (this.event.announcementAttachments ?? [])
      .map((a) => a.file?.mediaId)
      .filter((id): id is string => !!id);
    this.announcementEdited.emit({ eventId: this.event.id, content, mediaIds });
    this.isEditing = false;
  }

  async onDelete(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('CLUB_FEED.CONFIRM_DELETE_ANNOUNCEMENT'),
      danger: true,
    });
    if (!confirmed) return;
    this.announcementDeleted.emit(this.event.id);
  }

  imageAttachments(): AnnouncementAttachmentResponse[] {
    return (this.event.announcementAttachments ?? []).filter(
      (a) => !!a.file && (a.file.contentType?.startsWith('image/') ?? false),
    );
  }

  fileAttachments(): AnnouncementAttachmentResponse[] {
    return (this.event.announcementAttachments ?? []).filter(
      (a) => !!a.file && !(a.file.contentType?.startsWith('image/') ?? false),
    );
  }

  formatBytes(bytes: number | null | undefined): string {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  shortType(contentType: string | null | undefined): string {
    if (!contentType) return '';
    if (contentType === 'application/pdf') return 'PDF';
    if (contentType.includes('wordprocessingml')) return 'DOCX';
    if (contentType === 'application/msword') return 'DOC';
    if (contentType.includes('spreadsheetml')) return 'XLSX';
    if (contentType === 'application/vnd.ms-excel') return 'XLS';
    if (contentType.includes('presentationml')) return 'PPTX';
    if (contentType === 'application/vnd.ms-powerpoint') return 'PPT';
    if (contentType === 'text/csv') return 'CSV';
    if (contentType === 'text/plain') return 'TXT';
    const slash = contentType.lastIndexOf('/');
    return slash >= 0 ? contentType.slice(slash + 1).toUpperCase() : contentType.toUpperCase();
  }

  timeAgo(dateStr?: string): string {
    return feedTimeAgo(dateStr);
  }
}
