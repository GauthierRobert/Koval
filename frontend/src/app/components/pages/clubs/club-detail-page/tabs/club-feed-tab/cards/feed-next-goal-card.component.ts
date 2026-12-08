import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubFeedEventResponse, ReactionEmoji } from '../../../../../../../services/club.service';
import { FeedReactionBarComponent } from '../../../../../../shared/feed-reaction-bar/feed-reaction-bar.component';
import { uiLocale } from '../../../../../../../utils/locale.util';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-feed-next-goal-card',
  standalone: true,
  imports: [IconComponent, CommonModule, TranslatePipe, FeedReactionBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="fc">
      <header class="fc-head">
        <span class="fc-avatar fc-avatar--icon" aria-hidden="true">
          <svg appIcon="flag" width="18" height="18" stroke-width="2" aria-hidden="true"></svg>
        </span>
        <div class="fc-who">
          <span class="fc-name">{{ event.goalTitle }}</span>
          <span class="fc-sub">
            {{ 'CLUB_FEED.NEXT_GOAL' | translate }}
            @if (event.goalDate) {
              · {{ formatDate(event.goalDate) }}
            }
            @if (event.goalLocation) {
              · {{ event.goalLocation }}
            }
          </span>
        </div>
        <span class="countdown">
          <strong>{{ daysUntil }}</strong> {{ 'CLUB_FEED.DAYS' | translate }}
        </span>
      </header>

      @if (event.engagedAthletes && event.engagedAthletes.length > 0) {
        <div class="athletes">
          <span class="fc-stack" aria-hidden="true">
            @for (a of event.engagedAthletes.slice(0, 5); track a.userId) {
              <span [title]="a.displayName">
                @if (a.profilePicture) {
                  <img [src]="a.profilePicture" alt="" />
                } @else {
                  {{ a.displayName.charAt(0).toUpperCase() }}
                }
              </span>
            }
          </span>
          <span class="athletes-label"
            >{{ event.engagedAthletes.length }} {{ 'CLUB_FEED.ATHLETES_ENGAGED' | translate }}</span
          >
        </div>
      }

      <footer class="fc-foot">
        <app-feed-reaction-bar
          [reactions]="event.reactions"
          [currentUserId]="currentUserId"
          (toggled)="reacted.emit({ eventId: event.id, emoji: $event })"
        />
      </footer>
    </article>
  `,
  styleUrls: ['./feed-card.css'],
  styles: `
    .countdown {
      flex-shrink: 0;
      font-size: var(--text-sm);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .countdown strong {
      font-size: var(--text-lg);
      font-weight: var(--weight-bold);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .athletes {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
    }
    .athletes-label {
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
  `,
})
export class FeedNextGoalCardComponent {
  @Input() event!: ClubFeedEventResponse;
  @Input() currentUserId: string | null = null;
  @Output() reacted = new EventEmitter<{ eventId: string; emoji: ReactionEmoji }>();

  get daysUntil(): number {
    if (!this.event.goalDate) return 0;
    const diff = new Date(this.event.goalDate).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / 86400000));
  }

  formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString(uiLocale(), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}
