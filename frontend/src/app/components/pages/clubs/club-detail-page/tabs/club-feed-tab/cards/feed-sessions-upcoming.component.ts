import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  ClubDetail,
  ClubRaceGoalResponse,
  ClubTrainingSession,
} from '../../../../../../../models/club.model';
import {
  ClubSessionParticipationService,
  SessionParticipation,
} from '../../../../../../../services/club/club-session-participation.service';
import { FeedSessionCardComponent } from './feed-session-card.component';
import { FeedGoalPanelComponent } from './feed-goal-panel.component';

interface SessionView {
  session: ClubTrainingSession;
  participation: SessionParticipation;
}

interface FeedSessionsView {
  nextGoal: ClubRaceGoalResponse | null;
  /** Every club session of the week (weekly templates and one-off meetups), by start time. */
  sessions: SessionView[];
}

@Component({
  selector: 'app-feed-sessions-upcoming',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    TranslateModule,
    FeedSessionCardComponent,
    FeedGoalPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (vm.nextGoal) {
      <app-feed-goal-panel [goal]="vm.nextGoal" />
    }

    <section class="panel" [attr.aria-label]="weekLabel">
      <header class="panel-head">
        <h3 class="panel-title">{{ weekLabel }}</h3>
        <div class="week-nav">
          <button
            type="button"
            class="btn-icon btn-icon--sm"
            [attr.aria-label]="'CLUB_FEED.PREV_WEEK' | translate"
            (click)="weekChange.emit(-1)"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button
            type="button"
            class="btn-icon btn-icon--sm"
            [attr.aria-label]="'CLUB_FEED.NEXT_WEEK' | translate"
            (click)="weekChange.emit(1)"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </header>

      @if (vm.sessions.length === 0) {
        <p class="empty">{{ 'CLUB_FEED.NO_SESSIONS' | translate }}</p>
      } @else {
        <div class="list">
          @for (view of vm.sessions; track view.session.id) {
            <app-feed-session-card
              [session]="view.session"
              [participation]="view.participation"
              [selected]="selectedSessionId === view.session.id"
              (selectionToggle)="toggleSession($event)"
              (join)="joinClicked.emit($event)"
              (cancelRequest)="cancelClicked.emit($event)"
            />
          }
        </div>
        @if (vm.sessions.length > 3) {
          <a class="see-all" [routerLink]="['/clubs', club.id, 'sessions']">
            {{ 'CLUB_FEED.SEE_ALL_SESSIONS' | translate: { count: vm.sessions.length } }}
          </a>
        }
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-md);
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: 12px 10px 10px var(--space-md);
      background: var(--surface-elevated);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-lg);
    }
    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding-right: 2px;
    }
    .panel-title {
      margin: 0;
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    .week-nav {
      display: flex;
      gap: 2px;
    }
    .list {
      display: flex;
      flex-direction: column;
      margin-left: -6px;
    }
    .see-all {
      display: none;
      align-self: flex-start;
      padding: 4px 0;
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      color: var(--accent-text);
      text-decoration: none;
    }
    .see-all:hover {
      text-decoration: underline;
    }
    /* Narrow screens: the rail sits above the stream, so keep it short. */
    @media (max-width: 1100px) {
      .list > :nth-child(n + 4) {
        display: none;
      }
      .see-all {
        display: inline-block;
      }
    }
    .empty {
      margin: 0;
      padding: var(--space-sm) 0 var(--space-xs);
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
  `,
})
export class FeedSessionsUpcomingComponent {
  private participation = inject(ClubSessionParticipationService);

  @Input() set sessions(value: ClubTrainingSession[]) {
    this._sessions = value ?? [];
    this.rebuildView();
  }
  get sessions(): ClubTrainingSession[] {
    return this._sessions;
  }

  @Input() club!: ClubDetail;

  @Input() set currentUserId(value: string | null) {
    this._currentUserId = value;
    this.rebuildView();
  }
  get currentUserId(): string | null {
    return this._currentUserId;
  }

  @Input() weekLabel = '';

  @Input() set raceGoals(value: ClubRaceGoalResponse[]) {
    this._raceGoals = value ?? [];
    this.rebuildView();
  }
  get raceGoals(): ClubRaceGoalResponse[] {
    return this._raceGoals;
  }

  @Output() joinClicked = new EventEmitter<string>();
  @Output() cancelClicked = new EventEmitter<string>();
  @Output() weekChange = new EventEmitter<number>();

  selectedSessionId: string | null = null;
  vm: FeedSessionsView = { nextGoal: null, sessions: [] };

  private _sessions: ClubTrainingSession[] = [];
  private _currentUserId: string | null = null;
  private _raceGoals: ClubRaceGoalResponse[] = [];

  toggleSession(sessionId: string): void {
    this.selectedSessionId = this.selectedSessionId === sessionId ? null : sessionId;
  }

  private rebuildView(): void {
    const sessions = [...this._sessions]
      .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))
      .map((session) => ({
        session,
        participation: this.participation.getParticipation(session, this._currentUserId),
      }));
    this.vm = { nextGoal: this.computeNextGoal(), sessions };
  }

  private computeNextGoal(): ClubRaceGoalResponse | null {
    const now = Date.now();
    const future = this._raceGoals
      .filter((g) => !!g.raceDate && new Date(g.raceDate).getTime() > now)
      .sort((a, b) => new Date(a.raceDate!).getTime() - new Date(b.raceDate!).getTime());
    return future[0] ?? null;
  }
}
