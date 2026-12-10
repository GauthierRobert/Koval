import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { AuthService } from '../../../../../../services/auth.service';

import { IconComponent } from '../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-club-leaderboard-tab',
  standalone: true,
  imports: [IconComponent, CommonModule, TranslatePipe],
  templateUrl: './club-leaderboard-tab.component.html',
  styleUrl: './club-leaderboard-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubLeaderboardTabComponent {
  private clubFeedService = inject(ClubFeedService);
  private authService = inject(AuthService);

  leaderboard$ = this.clubFeedService.leaderboard$;
  loading$ = this.clubFeedService.leaderboardLoading$;
  currentUserId$ = this.authService.user$.pipe(map((u) => u?.id ?? null));

  getMaxTss(entries: { weeklyTss: number }[]): number {
    return entries.length > 0 ? Math.max(...entries.map((e) => e.weeklyTss)) : 1;
  }

  getBarWidth(tss: number, maxTss: number): number {
    if (maxTss === 0) return 0;
    return Math.round((tss / maxTss) * 100);
  }
}
