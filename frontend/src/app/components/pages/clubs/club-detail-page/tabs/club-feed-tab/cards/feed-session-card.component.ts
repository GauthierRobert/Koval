import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubTrainingSession } from '../../../../../../../models/club.model';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { SessionParticipation } from '../../../../../../../services/club/club-session-participation.service';
import { formatTimeOfDay } from '../../../../../../../utils/date.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

/**
 * One session in the feed's "This week" rail: date block, title, time and attendance,
 * with the join / leave action always in reach. Clicking the row reveals the details.
 */
@Component({
  selector: 'app-feed-session-card',
  standalone: true,
  imports: [IconComponent, CommonModule, TranslatePipe, SportIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row" [class.row--cancelled]="session.cancelled" [class.row--open]="selected">
      <button
        type="button"
        class="row-main"
        [attr.aria-expanded]="selected"
        (click)="selectionToggle.emit(session.id)"
      >
        <span class="date" aria-hidden="true">
          <span class="date-day">{{ weekday }}</span>
          <span class="date-num">{{ dayOfMonth }}</span>
        </span>
        <span class="info">
          <span class="title">
            <app-sport-icon [sport]="$any(session.sport ?? 'CYCLING')" [size]="13" />
            {{ session.title }}
          </span>
          <span class="meta">
            {{ time }} ·
            {{ 'CLUB_FEED.GOING_COUNT' | translate: { count: session.participantIds.length } }}
            @if (session.maxParticipants) {
              / {{ session.maxParticipants }}
            }
            @if (session.recurringTemplateId) {
              · {{ 'CLUB_FEED.WEEKLY' | translate }}
            }
          </span>
        </span>
      </button>

      <div class="status">
        @if (session.cancelled) {
          <span class="ui-tag ui-tag--danger">{{ 'CLUB_FEED.CANCELLED' | translate }}</span>
        } @else if (participation.joined) {
          <span class="going">
            <svg appIcon="check" width="13" height="13" stroke-width="2.5" aria-hidden="true"></svg>
            {{ 'CLUB_FEED.JOINED' | translate }}
          </span>
        } @else if (participation.onWaitingList) {
          <span class="ui-tag">#{{ participation.waitingListPosition }}</span>
        } @else {
          <button
            type="button"
            class="btn-secondary small join"
            (click)="join.emit(session.id); $event.stopPropagation()"
          >
            {{
              participation.full
                ? ('CLUB_FEED.JOIN_WAITLIST_SHORT' | translate)
                : ('CLUB_FEED.JOIN' | translate)
            }}
          </button>
        }
      </div>

      @if (selected) {
        <div class="details">
          @if (session.location) {
            <span class="detail">{{ session.location }}</span>
          }
          @if (session.durationMinutes) {
            <span class="detail">{{ session.durationMinutes }} min</span>
          }
          @if (session.description) {
            <p class="desc">{{ session.description }}</p>
          }
          @if (participation.onWaitingList) {
            <span class="detail">{{
              'CLUB_SESSIONS.WAITING_LIST_POSITION'
                | translate: { position: participation.waitingListPosition }
            }}</span>
          }
          @if (!session.cancelled && (participation.joined || participation.onWaitingList)) {
            <button
              type="button"
              class="btn-ghost small leave"
              (click)="cancelRequest.emit(session.id); $event.stopPropagation()"
            >
              {{
                participation.onWaitingList
                  ? ('CLUB_SESSIONS.BTN_LEAVE_WAITING_LIST' | translate)
                  : ('CLUB_FEED.NOT_GOING' | translate)
              }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 0 var(--space-sm);
      padding: var(--space-sm) var(--space-sm) var(--space-sm) 0;
      border-radius: var(--radius-md);
    }
    .row--cancelled .row-main {
      opacity: 0.55;
    }
    .row-main {
      display: flex;
      align-items: center;
      gap: var(--space-md);
      min-width: 0;
      padding: var(--space-xs) var(--space-sm);
      background: none;
      border: none;
      border-radius: var(--radius-md);
      font: inherit;
      text-align: left;
      color: inherit;
      cursor: pointer;
    }
    .row-main:hover {
      background: var(--overlay-5);
    }
    .date {
      flex-shrink: 0;
      width: 38px;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--space-xs) 0;
      border-radius: var(--radius-sm);
      background: var(--overlay-5);
      line-height: 1.1;
    }
    .date-day {
      font-size: var(--text-xs);
      font-weight: var(--weight-semibold);
      color: var(--text-dim);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .date-num {
      font-size: var(--text-lg);
      font-weight: var(--weight-bold);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .title {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      font-size: var(--text-sm);
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .status {
      display: flex;
      justify-content: flex-end;
    }
    .join {
      border-color: var(--glass-border);
    }
    .going {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
      color: var(--success-color);
      white-space: nowrap;
    }
    .details {
      grid-column: 1 / -1;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-sm) var(--space-sm) 56px;
    }
    .detail {
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .desc {
      margin: 0;
      font-size: var(--text-sm);
      line-height: var(--leading-normal);
      color: var(--text-color);
    }
    .leave {
      margin-top: 2px;
      margin-left: -8px;
    }
  `,
})
export class FeedSessionCardComponent {
  @Input({ required: true }) session!: ClubTrainingSession;
  @Input({ required: true }) participation!: SessionParticipation;
  @Input() selected = false;

  @Output() selectionToggle = new EventEmitter<string>();
  @Output() join = new EventEmitter<string>();
  @Output() cancelRequest = new EventEmitter<string>();

  private get date(): Date | null {
    const d = this.session.scheduledAt ? new Date(this.session.scheduledAt) : null;
    return d && !isNaN(d.getTime()) ? d : null;
  }

  get weekday(): string {
    return this.date?.toLocaleDateString(uiLocale(), { weekday: 'short' }) ?? '';
  }

  get dayOfMonth(): string {
    return this.date ? String(this.date.getDate()) : '';
  }

  get time(): string {
    return formatTimeOfDay(this.date);
  }
}
