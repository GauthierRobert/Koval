import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubRaceGoalResponse } from '../../../../../../../models/club.model';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { formatGoalDate, getDaysUntil } from '../../../../../../../utils/club-session-date';

@Component({
  selector: 'app-feed-goal-panel',
  standalone: true,
  imports: [CommonModule, TranslatePipe, SportIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="goal">
      <div class="goal-top">
        <span class="label">{{ 'CLUB_FEED.NEXT_GOAL' | translate }}</span>
        <span class="countdown"
          ><strong>{{ daysUntil }}</strong> {{ 'CLUB_FEED.DAYS' | translate }}</span
        >
      </div>
      <div class="title">
        <app-sport-icon [sport]="$any(goal.sport)" [size]="14" />
        <span>{{ goal.title }}</span>
      </div>
      <span class="meta">
        {{ formattedDate }}
        @if (goal.location) {
          · {{ goal.location }}
        }
      </span>
      @if (goal.participants.length > 0) {
        <div class="athletes">
          <span class="stack" aria-hidden="true">
            @for (a of goal.participants.slice(0, 5); track a.userId) {
              <span [title]="a.displayName">
                @if (a.profilePicture) {
                  <img [src]="a.profilePicture" alt="" />
                } @else {
                  {{ a.displayName.charAt(0).toUpperCase() }}
                }
              </span>
            }
          </span>
          <span class="meta"
            >{{ goal.participants.length }} {{ 'CLUB_FEED.ATHLETES_ENGAGED' | translate }}</span
          >
        </div>
      }
    </section>
  `,
  styles: `
    .goal {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--card-padding);
      background: var(--card-bg);
      border: var(--card-border);
      border-radius: var(--card-radius);
      backdrop-filter: var(--card-backdrop-filter);
      -webkit-backdrop-filter: var(--card-backdrop-filter);
      box-shadow: var(--shadow-glass);
    }
    .goal-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-sm);
    }
    .label {
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .countdown {
      font-size: var(--text-sm);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .countdown strong {
      font-size: var(--text-lg);
      font-weight: var(--weight-bold);
      color: var(--accent-text);
      font-variant-numeric: tabular-nums;
    }
    .title {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
      min-width: 0;
    }
    .title span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .athletes {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      margin-top: var(--space-sm);
    }
    .stack {
      display: flex;
    }
    .stack > span {
      width: 22px;
      height: 22px;
      margin-left: -6px;
      border-radius: 50%;
      border: 2px solid var(--surface-color);
      display: grid;
      place-items: center;
      overflow: hidden;
      background: var(--overlay-10);
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: var(--weight-semibold);
    }
    .stack > span:first-child {
      margin-left: 0;
    }
    .stack img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class FeedGoalPanelComponent {
  @Input({ required: true }) goal!: ClubRaceGoalResponse;

  get daysUntil(): number {
    return getDaysUntil(this.goal.raceDate);
  }

  get formattedDate(): string {
    return formatGoalDate(this.goal.raceDate);
  }
}
