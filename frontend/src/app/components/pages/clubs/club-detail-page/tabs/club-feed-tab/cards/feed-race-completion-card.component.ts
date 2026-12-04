import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { ClubFeedEventResponse, ReactionEmoji } from '../../../../../../../services/club.service';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { FeedCommentsSectionComponent } from './feed-comments-section.component';
import { feedTimeAgo } from './feed-time';
import { uiLocale } from '../../../../../../../utils/locale.util';

@Component({
  selector: 'app-feed-race-completion-card',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    FeedReactionBarComponent,
    FeedCommentsSectionComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article data-testid="feed-event" class="fc">
      <header class="fc-head">
        <span class="fc-avatar fc-avatar--icon" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        </span>
        <div class="fc-who">
          <span class="fc-name">{{ event.raceTitle }}</span>
          <span class="fc-sub">
            {{ 'CLUB_FEED.RACE_COMPLETED' | translate }} · {{ formatDate(event.raceDate) }}
          </span>
        </div>
        <time class="fc-time" [attr.datetime]="event.createdAt">{{
          timeAgo(event.createdAt)
        }}</time>
      </header>

      @if (event.raceCompletions && event.raceCompletions.length > 0) {
        <ul class="fc-people">
          @for (c of event.raceCompletions; track c.userId) {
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
              @if (c.finishTime) {
                <span class="fc-person__value finish">{{ c.finishTime }}</span>
              }
            </li>
          }
        </ul>
      }

      <div class="actions">
        @if (!hasGivenKudos) {
          <button
            type="button"
            class="fc-kudos"
            [disabled]="kudosLoading"
            [title]="'CLUB_FEED.KUDOS_HINT' | translate"
            (click)="onGiveKudos()"
          >
            @if (kudosLoading) {
              <span class="btn-spinner"></span>
            } @else {
              <span class="fc-strava"
                ><svg width="12" height="12" viewBox="0 0 24 24" fill="#fc4c02" aria-hidden="true">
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
    .finish {
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    .actions {
      display: flex;
    }
  `,
})
export class FeedRaceCompletionCardComponent {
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

  kudosLoading = false;

  get hasGivenKudos(): boolean {
    return !!this.currentUserId && (this.event.kudosGivenBy ?? []).includes(this.currentUserId);
  }

  onGiveKudos(): void {
    this.kudosLoading = true;
    this.kudosRequested.emit(this.event.id);
  }

  formatDate(dateStr?: string): string {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString(uiLocale(), {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }

  timeAgo(dateStr?: string): string {
    return feedTimeAgo(dateStr);
  }
}
