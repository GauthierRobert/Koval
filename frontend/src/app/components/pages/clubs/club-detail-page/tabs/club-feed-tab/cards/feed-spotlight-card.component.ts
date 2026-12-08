import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  ClubFeedEventResponse,
  ReactionEmoji,
  SpotlightBadge,
} from '../../../../../../../services/club.service';
import { KovalImageComponent } from '../../../../../../shared/koval-image/koval-image.component';
import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { KovalMentionTextComponent } from '../../../../../../shared/koval-mention-text/koval-mention-text.component';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { FeedCommentsSectionComponent } from './feed-comments-section.component';

const BADGE_LABEL_KEY: Record<SpotlightBadge, string> = {
  MILESTONE: 'CLUB_FEED.SPOTLIGHT_BADGE_MILESTONE',
  COMEBACK: 'CLUB_FEED.SPOTLIGHT_BADGE_COMEBACK',
  NEW_MEMBER: 'CLUB_FEED.SPOTLIGHT_BADGE_NEW_MEMBER',
  PR: 'CLUB_FEED.SPOTLIGHT_BADGE_PR',
  GRIT: 'CLUB_FEED.SPOTLIGHT_BADGE_GRIT',
  CUSTOM: 'CLUB_FEED.SPOTLIGHT_BADGE_CUSTOM',
};

const BADGE_GLYPH: Record<SpotlightBadge, string> = {
  MILESTONE: '\u{1F3C6}',
  COMEBACK: '\u{1F525}',
  NEW_MEMBER: '\u{1F44B}',
  PR: '\u{1F31F}',
  GRIT: '\u{1F4AA}',
  CUSTOM: '\u{2728}',
};

@Component({
  selector: 'app-feed-spotlight-card',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    KovalImageComponent,
    KovalMentionTextComponent,
    FeedReactionBarComponent,
    FeedCommentsSectionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article data-testid="feed-event" class="fc spotlight">
      <header class="fc-head">
        <span class="fc-avatar spotlight-avatar" aria-hidden="true">
          @if (event.spotlightedProfilePicture) {
            <img [src]="event.spotlightedProfilePicture" alt="" />
          } @else {
            {{ event.spotlightedDisplayName?.charAt(0)?.toUpperCase() }}
          }
        </span>
        <div class="fc-who">
          <span class="fc-name">{{ event.spotlightedDisplayName }}</span>
          <span class="fc-sub">
            <span aria-hidden="true">{{ badgeGlyph }}</span>
            {{ badgeLabel | translate }} · {{ 'CLUB_FEED.SPOTLIGHTED_BY' | translate }}
            {{ event.authorName }}
          </span>
        </div>
        @if (canManage) {
          <div class="fc-menu">
            <button type="button" class="danger" (click)="onDelete()">
              {{ 'COMMON.DELETE' | translate }}
            </button>
          </div>
        }
        @if (event.spotlightExpiresAt) {
          <span class="fc-time">{{ daysRemainingLabel }}</span>
        }
      </header>

      <h3 class="spotlight-title">{{ event.spotlightTitle }}</h3>

      @if (event.spotlightMessage) {
        <div class="fc-text">
          <app-koval-mention-text
            [text]="event.spotlightMessage"
            [mentions]="event.mentionRefs ?? []"
          />
        </div>
      }

      @if (imageAttachments.length > 0) {
        <div class="images" [class.images--single]="imageAttachments.length === 1">
          @for (a of imageAttachments; track a.id) {
            <a class="image-link" [href]="a.file?.originalUrl" target="_blank" rel="noopener">
              <koval-image [media]="a.file" size="medium" [alt]="a.file?.originalFileName || ''" />
            </a>
          }
        </div>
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
    .spotlight-avatar {
      width: 44px;
      height: 44px;
      font-size: var(--text-lg);
    }
    .spotlight-title {
      margin: 0;
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
      line-height: var(--leading-snug);
      color: var(--text-color);
    }
    .images {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-sm);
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
  `,
})
export class FeedSpotlightCardComponent {
  @Input({ required: true }) clubId!: string;
  @Input() event!: ClubFeedEventResponse;
  @Input() currentUserId: string | null = null;
  @Input() canManage = false;

  @Output() reacted = new EventEmitter<{ eventId: string; emoji: ReactionEmoji }>();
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
  @Output() spotlightDeleted = new EventEmitter<string>();

  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);

  get badgeGlyph(): string {
    return this.event.spotlightBadge ? BADGE_GLYPH[this.event.spotlightBadge] : '\u{2728}';
  }

  get badgeLabel(): string {
    return this.event.spotlightBadge
      ? BADGE_LABEL_KEY[this.event.spotlightBadge]
      : 'CLUB_FEED.SPOTLIGHT_BADGE_CUSTOM';
  }

  get imageAttachments() {
    return (this.event.announcementAttachments ?? []).filter(
      (a) => !!a.file && (a.file.contentType?.startsWith('image/') ?? false),
    );
  }

  get daysRemainingLabel(): string {
    if (!this.event.spotlightExpiresAt) return '';
    const ms = new Date(this.event.spotlightExpiresAt).getTime() - Date.now();
    if (ms <= 0) return this.translate.instant('CLUB_FEED.SPOTLIGHT_EXPIRED');
    const days = Math.ceil(ms / 86400000);
    return this.translate.instant('CLUB_FEED.SPOTLIGHT_ENDS_IN', { days });
  }

  async onDelete(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('CLUB_FEED.CONFIRM_DELETE_SPOTLIGHT'),
      danger: true,
    });
    if (!confirmed) return;
    this.spotlightDeleted.emit(this.event.id);
  }
}
