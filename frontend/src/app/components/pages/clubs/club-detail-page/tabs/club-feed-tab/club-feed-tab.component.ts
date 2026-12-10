import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map, Observable } from 'rxjs';
import {
  canManageClub,
  ClubDetail,
  ClubFeedEventResponse,
  ClubFeedResponse,
} from '../../../../../../services/club.service';
import { AuthService } from '../../../../../../services/auth.service';
import { ClubFeedSseService } from '../../../../../../services/club-feed-sse.service';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { FeedSessionCompletionCardComponent } from './cards/feed-session-completion-card.component';
import { FeedAnnouncementCardComponent } from './cards/feed-announcement-card.component';
import { FeedNextGoalCardComponent } from './cards/feed-next-goal-card.component';
import { FeedRaceCompletionCardComponent } from './cards/feed-race-completion-card.component';
import { FeedSessionsUpcomingComponent } from './cards/feed-sessions-upcoming.component';
import { FeedSpotlightCardComponent } from './cards/feed-spotlight-card.component';
import { SpotlightComposerComponent } from './cards/spotlight-composer.component';
import { KovalAttachmentUploaderComponent } from '../../../../../shared/koval-attachment-uploader/koval-attachment-uploader.component';
import { KovalMentionInputComponent } from '../../../../../shared/koval-mention-input/koval-mention-input.component';
import { CreateSpotlightData, ReactionEmoji } from '../../../../../../models/club.model';
import { uiLocale } from '../../../../../../utils/locale.util';

import { IconComponent } from '../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-club-feed-tab',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    FeedSessionCompletionCardComponent,
    FeedAnnouncementCardComponent,
    FeedNextGoalCardComponent,
    FeedRaceCompletionCardComponent,
    FeedSessionsUpcomingComponent,
    FeedSpotlightCardComponent,
    SpotlightComposerComponent,
    KovalAttachmentUploaderComponent,
    KovalMentionInputComponent,
  ],
  templateUrl: './club-feed-tab.component.html',
  styleUrl: './club-feed-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubFeedTabComponent implements OnInit, OnDestroy, OnChanges {
  @Input() club!: ClubDetail;

  private clubFeedService = inject(ClubFeedService);
  private translate = inject(TranslateService);
  private clubSessionService = inject(ClubSessionService);
  private authService = inject(AuthService);
  private sseService = inject(ClubFeedSseService);
  private destroyRef = inject(DestroyRef);

  feedEvents$ = this.clubFeedService.feedEvents$;
  sessions$ = this.clubSessionService.sessions$;
  raceGoals$ = this.clubFeedService.raceGoals$;
  user$ = this.authService.user$;

  readonly currentUserId = toSignal(this.user$.pipe(map((u) => u?.id ?? null)), {
    initialValue: null,
  });
  currentPage = 0;
  weekOffset = 0;

  // Announcement composer
  readonly announcementText = signal('');
  readonly composerExpanded = signal(false);
  announcementMediaIds: string[] = [];
  announcementMentionIds: string[] = [];
  readonly announcementResetTick = signal(0);
  isCoachOrAdmin = false;

  // Spotlight composer
  readonly spotlightOpen = signal(false);

  ngOnInit(): void {
    this.wireSseSubscriptions();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['club'] && this.club) {
      this.isCoachOrAdmin = canManageClub(this.club.currentMemberRole);
      // A refreshed club object for the same club keeps the stream and the loaded feed.
      const previous = changes['club'].previousValue as { id?: string } | undefined;
      if (previous?.id === this.club.id) return;

      this.clubFeedService.loadFeedEvents(this.club.id);
      this.clubFeedService.loadRaceGoals(this.club.id);
      this.loadSessionsForWeek();
      this.sseService.connect(this.club.id);
    }
  }

  ngOnDestroy(): void {
    this.sseService.disconnect();
  }

  loadMore(feed: ClubFeedResponse): void {
    if (!feed.hasMore) return;
    this.currentPage++;
    this.clubFeedService.loadFeedEvents(this.club.id, this.currentPage);
  }

  onWeekChange(direction: number): void {
    this.weekOffset += direction;
    this.loadSessionsForWeek();
  }

  get weekLabel(): string {
    const { from } = this.getWeekRange();
    const monday = new Date(from);
    if (this.weekOffset === 0) return this.translate.instant('COMMON.THIS_WEEK');
    if (this.weekOffset === 1) return this.translate.instant('CLUB_FEED.NEXT_WEEK_LABEL');
    if (this.weekOffset === -1) return this.translate.instant('CLUB_FEED.LAST_WEEK_LABEL');
    const date = monday.toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
    return this.translate.instant('CLUB_FEED.WEEK_OF', { date });
  }

  onJoinSession(sessionId: string): void {
    this.clubSessionService.joinSession(this.club.id, sessionId).subscribe(() => {
      this.loadSessionsForWeek();
    });
  }

  onCancelSession(sessionId: string): void {
    this.clubSessionService.cancelSession(this.club.id, sessionId).subscribe(() => {
      this.loadSessionsForWeek();
    });
  }

  onGiveKudos(eventId: string): void {
    this.clubFeedService.giveKudos(this.club.id, eventId).subscribe({
      next: () => {
        const userId = this.currentUserId();
        if (userId) this.clubFeedService.markKudosGiven(eventId, userId);
      },
      // Failures are surfaced by the error interceptor.
      error: () => undefined,
    });
  }

  submitAnnouncement(): void {
    const text = this.announcementText().trim();
    if (!text) return;
    this.clubFeedService
      .createAnnouncement(
        this.club.id,
        text,
        this.announcementMediaIds,
        this.announcementMentionIds,
      )
      .subscribe({
        next: () => {
          this.resetAnnouncementComposer();
          this.composerExpanded.set(false);
        },
      });
  }

  onAnnouncementTextChange(text: string): void {
    this.announcementText.set(text);
    if (text.length > 0) this.composerExpanded.set(true);
  }

  onAnnouncementAttached(mediaIds: string[]): void {
    this.announcementMediaIds = mediaIds;
  }

  cancelAnnouncement(): void {
    this.composerExpanded.set(false);
    this.resetAnnouncementComposer();
  }

  onCommentSubmitted(ev: { eventId: string; content: string; mentionUserIds: string[] }): void {
    this.clubFeedService
      .addComment(this.club.id, ev.eventId, ev.content, ev.mentionUserIds ?? [])
      .subscribe({
        next: (comment) => {
          this.clubFeedService.updateFeedEventComment(ev.eventId, comment);
        },
      });
  }

  onReplySubmitted(ev: {
    eventId: string;
    parentCommentId: string;
    content: string;
    mentionUserIds: string[];
  }): void {
    this.clubFeedService
      .addReply(this.club.id, ev.eventId, ev.parentCommentId, ev.content, ev.mentionUserIds ?? [])
      .subscribe({
        next: (reply) => {
          this.clubFeedService.updateFeedEventComment(ev.eventId, reply);
        },
      });
  }

  onEventReacted(ev: { eventId: string; emoji: ReactionEmoji }): void {
    const userId = this.currentUserId();
    if (!userId) return;
    this.clubFeedService.optimisticToggleEventReaction(ev.eventId, ev.emoji, userId);
    this.clubFeedService
      .toggleEventReaction(this.club.id, ev.eventId, ev.emoji)
      .subscribe({ error: () => undefined });
  }

  onCommentReacted(ev: { eventId: string; commentId: string; emoji: ReactionEmoji }): void {
    const userId = this.currentUserId();
    if (!userId) return;
    this.clubFeedService
      .toggleCommentReaction(this.club.id, ev.eventId, ev.commentId, ev.emoji)
      .subscribe({
        next: (state) => {
          this.clubFeedService.applyReactionUpdate({
            feedEventId: ev.eventId,
            commentId: ev.commentId,
            emoji: ev.emoji,
            count: state.count,
            actorUserId: userId,
            added: state.userReacted,
          });
        },
      });
  }

  // --- Spotlights ---

  openSpotlightComposer(): void {
    this.spotlightOpen.set(true);
  }

  cancelSpotlightComposer(): void {
    this.spotlightOpen.set(false);
  }

  submitSpotlight(data: CreateSpotlightData): void {
    this.clubFeedService.createSpotlight(this.club.id, data).subscribe({
      next: () => this.spotlightOpen.set(false),
    });
  }

  onSpotlightDeleted(eventId: string): void {
    this.clubFeedService.deleteSpotlight(this.club.id, eventId).subscribe({
      next: () => {
        this.clubFeedService.removeFeedEvent(eventId);
      },
    });
  }

  onCommentEdited(ev: { eventId: string; commentId: string; content: string }): void {
    this.clubFeedService
      .updateComment(this.club.id, ev.eventId, ev.commentId, ev.content)
      .subscribe({
        next: (comment) => {
          this.clubFeedService.replaceFeedEventComment(ev.eventId, comment);
        },
      });
  }

  onCommentDeleted(ev: { eventId: string; commentId: string }): void {
    this.clubFeedService.deleteComment(this.club.id, ev.eventId, ev.commentId).subscribe({
      next: () => {
        this.clubFeedService.removeFeedEventComment(ev.eventId, ev.commentId);
      },
    });
  }

  onAnnouncementEdited(ev: { eventId: string; content: string; mediaIds: string[] }): void {
    this.clubFeedService
      .updateAnnouncement(this.club.id, ev.eventId, ev.content, ev.mediaIds)
      .subscribe({
        next: (event) => {
          this.clubFeedService.replaceFeedEvent(event);
        },
      });
  }

  onAnnouncementDeleted(eventId: string): void {
    this.clubFeedService.deleteAnnouncement(this.club.id, eventId).subscribe({
      next: () => {
        this.clubFeedService.removeFeedEvent(eventId);
      },
    });
  }

  trackByEventId(_i: number, event: ClubFeedEventResponse): string {
    return event.id;
  }

  private resetAnnouncementComposer(): void {
    this.announcementText.set('');
    this.announcementMediaIds = [];
    this.announcementMentionIds = [];
    this.announcementResetTick.update((tick) => tick + 1);
  }

  private wireSseSubscriptions(): void {
    this.bindSse(this.sseService.onCompletionUpdate$, (payload) =>
      this.clubFeedService.updateFeedEventCompletion(
        payload.feedEventId,
        payload.completionCount,
        payload.latestCompletion,
      ),
    );
    this.bindSse(this.sseService.onNewFeedEvent$, (event) =>
      this.clubFeedService.addFeedEvent(event),
    );
    this.bindSse(this.sseService.onKudosUpdate$, (payload) =>
      this.clubFeedService.markKudosGiven(payload.feedEventId, payload.givenByUserId),
    );
    this.bindSse(this.sseService.onCommentUpdate$, (payload) =>
      this.clubFeedService.updateFeedEventComment(payload.feedEventId, payload.comment),
    );
    this.bindSse(this.sseService.onCommentEdited$, (payload) =>
      this.clubFeedService.replaceFeedEventComment(payload.feedEventId, payload.comment),
    );
    this.bindSse(this.sseService.onCommentDeleted$, (payload) =>
      this.clubFeedService.removeFeedEventComment(payload.feedEventId, payload.commentId),
    );
    this.bindSse(this.sseService.onFeedEventUpdated$, (event) =>
      this.clubFeedService.replaceFeedEvent(event),
    );
    this.bindSse(this.sseService.onFeedEventDeleted$, (payload) =>
      this.clubFeedService.removeFeedEvent(payload.feedEventId),
    );
    this.bindSse(this.sseService.onReactionUpdate$, (payload) =>
      this.clubFeedService.applyReactionUpdate(payload),
    );
    this.bindSse(this.sseService.onCommentReplyAdded$, (payload) =>
      this.clubFeedService.updateFeedEventComment(payload.feedEventId, payload.comment),
    );
  }

  private bindSse<T>(stream$: Observable<T>, handle: (payload: T) => void): void {
    stream$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(handle);
  }

  private loadSessionsForWeek(): void {
    const { from, to } = this.getWeekRange();
    this.clubSessionService.loadSessionsForRange(this.club.id, from, to);
  }

  private getWeekRange(): { from: string; to: string } {
    const now = new Date();
    const day = now.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset + this.weekOffset * 7);
    monday.setHours(0, 0, 0, 0);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 7);
    return { from: monday.toISOString(), to: sunday.toISOString() };
  }
}
