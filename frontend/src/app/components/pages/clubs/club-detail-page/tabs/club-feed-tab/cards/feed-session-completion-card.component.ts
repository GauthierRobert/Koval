import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubFeedEventResponse, ReactionEmoji } from '../../../../../../../services/club.service';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { FeedCommentsSectionComponent } from './feed-comments-section.component';
import { feedTimeAgo } from './feed-time';
import { uiLocale } from '../../../../../../../utils/locale.util';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-feed-session-completion-card',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    SportIconComponent,
    FeedReactionBarComponent,
    FeedCommentsSectionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article data-testid="feed-event" class="fc">
      <header class="fc-head">
        <span class="fc-avatar fc-avatar--icon" aria-hidden="true">
          <app-sport-icon [sport]="$any(event.sessionSport ?? 'CYCLING')" [size]="18" />
        </span>
        <div class="fc-who">
          <span class="fc-name">{{ event.sessionTitle }}</span>
          <span class="fc-sub">{{ formatDate(event.sessionScheduledAt) }}</span>
        </div>
        <time class="fc-time" [attr.datetime]="event.createdAt">{{
          timeAgo(event.createdAt)
        }}</time>
      </header>

      <div class="summary">
        <button
          type="button"
          class="summary-toggle"
          [attr.aria-expanded]="expanded"
          (click)="expanded = !expanded"
        >
          <span class="fc-stack" aria-hidden="true">
            @for (c of displayedCompletions; track c.userId) {
              <span [title]="c.displayName">
                @if (c.profilePicture) {
                  <img [src]="c.profilePicture" alt="" />
                } @else {
                  {{ c.displayName.charAt(0).toUpperCase() }}
                }
              </span>
            }
            @if (extraCount > 0) {
              <span>+{{ extraCount }}</span>
            }
          </span>
          <span class="summary-label">
            {{
              'CLUB_FEED.ATHLETES_COMPLETED' | translate: { count: event.completions?.length ?? 0 }
            }}
          </span>
          <svg
            appIcon="chevron-down"
            width="14"
            height="14"
            stroke-width="2"
            class="chevron"
            [class.rotated]="expanded"
            aria-hidden="true"
          ></svg>
        </button>
        <div class="summary-action">
          @if (!hasGivenKudos) {
            <button
              type="button"
              data-testid="feed-kudos-btn"
              class="fc-kudos"
              [disabled]="kudosLoading"
              [title]="'CLUB_FEED.KUDOS_HINT' | translate"
              (click)="onGiveKudos()"
            >
              @if (kudosLoading) {
                <span class="btn-spinner"></span>
              } @else {
                <span class="fc-strava"
                  ><svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="#fc4c02"
                    aria-hidden="true"
                  >
                    <path
                      d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169"
                    /></svg
                ></span>
              }
              {{ 'CLUB_FEED.GIVE_KUDOS' | translate }}
            </button>
          } @else {
            <span class="kudos-given" [title]="'CLUB_FEED.KUDOS_HINT' | translate">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {{ 'CLUB_FEED.KUDOS_GIVEN' | translate }}
            </span>
          }
        </div>
      </div>

      @if (expanded) {
        <ul class="fc-people">
          @for (c of event.completions; track c.userId) {
            <li class="fc-person">
              <span class="fc-avatar" aria-hidden="true">
                @if (c.profilePicture) {
                  <img [src]="c.profilePicture" alt="" />
                } @else {
                  {{ c.displayName.charAt(0).toUpperCase() }}
                }
              </span>
              <span class="fc-person__name">{{ c.displayName }}</span>
              @if (c.stravaActivityId) {
                <span class="fc-strava" title="Strava"
                  ><svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="#fc4c02"
                    aria-hidden="true"
                  >
                    <path
                      d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169"
                    /></svg
                ></span>
              }
              <span class="fc-person__value">{{ formatTime(c.completedAt) }}</span>
            </li>
          }
        </ul>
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
    .summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      flex-wrap: wrap;
    }
    .summary-toggle {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      min-width: 0;
      padding: var(--space-xs) var(--space-sm) var(--space-xs) 0;
      background: none;
      border: none;
      border-radius: var(--radius-sm);
      font: inherit;
      color: var(--text-color);
      cursor: pointer;
    }
    .summary-label {
      font-size: var(--text-base);
      font-weight: var(--weight-medium);
    }
    .chevron {
      flex-shrink: 0;
      color: var(--text-dim);
      transition: transform var(--transition-fast);
    }
    .chevron.rotated {
      transform: rotate(180deg);
    }
    .summary-toggle:hover .chevron {
      color: var(--text-color);
    }
  `,
})
export class FeedSessionCompletionCardComponent {
  @Input({ required: true }) clubId!: string;
  @Input() event!: ClubFeedEventResponse;
  @Input() currentUserId: string | null = null;
  @Output() kudosRequested = new EventEmitter<string>();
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

  expanded = false;
  kudosLoading = false;

  get displayedCompletions() {
    return (this.event.completions ?? []).slice(0, 5);
  }

  get extraCount() {
    return Math.max(0, (this.event.completions?.length ?? 0) - 5);
  }

  get hasGivenKudos(): boolean {
    return !!this.currentUserId && (this.event.kudosGivenBy ?? []).includes(this.currentUserId);
  }

  onGiveKudos(): void {
    this.kudosLoading = true;
    this.kudosRequested.emit(this.event.id);
  }

  formatDate(dateStr?: string): string {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleString(uiLocale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatTime(dateStr?: string): string {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
  }

  timeAgo(dateStr?: string): string {
    return feedTimeAgo(dateStr);
  }
}
