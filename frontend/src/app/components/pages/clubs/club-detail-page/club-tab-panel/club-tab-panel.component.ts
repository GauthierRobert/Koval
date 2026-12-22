import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ClubDetail, ClubTrainingSession } from '../../../../../services/club.service';
import { ClubTabId } from '../club-tab-bar/club-tabs';
import { ClubFeedTabComponent } from '../tabs/club-feed-tab/club-feed-tab.component';
import { ClubSessionsTabComponent } from '../tabs/club-sessions-tab/club-sessions-tab.component';
import { ClubMembersTabComponent } from '../tabs/club-members-tab/club-members-tab.component';
import { ClubStatsTabComponent } from '../tabs/club-stats-tab/club-stats-tab.component';
import { ClubLeaderboardTabComponent } from '../tabs/club-leaderboard-tab/club-leaderboard-tab.component';
import { ClubRaceGoalsTabComponent } from '../tabs/club-race-goals-tab/club-race-goals-tab.component';
import { ClubChatTabComponent } from '../tabs/club-chat-tab/club-chat-tab.component';
import { ClubTestsTabComponent } from '../tabs/club-tests-tab/club-tests-tab.component';

/** What the selected tab of a club shows. Each tab is its own lazy chunk. */
@Component({
  selector: 'app-club-tab-panel',
  standalone: true,
  imports: [
    ClubFeedTabComponent,
    ClubSessionsTabComponent,
    ClubMembersTabComponent,
    ClubStatsTabComponent,
    ClubLeaderboardTabComponent,
    ClubRaceGoalsTabComponent,
    ClubChatTabComponent,
    ClubTestsTabComponent,
  ],
  templateUrl: './club-tab-panel.component.html',
  styleUrl: './club-tab-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubTabPanelComponent {
  readonly club = input.required<ClubDetail>();
  readonly tab = input.required<ClubTabId | null>();
  /** A visitor reads the agenda without any tab bar, so it is no tab panel. */
  readonly isMember = input(false);
  /** The session a workout is to be attached to. */
  readonly attachWorkout = output<ClubTrainingSession>();
  readonly chatViewChange = output<'list' | 'chat'>();
}
