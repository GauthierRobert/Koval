import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { UiIconName } from '../../../../../shared/icon/ui-icon.shapes';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { BADGES, Career, experience, Level, levelOf } from '../../engine/career';
import { challengeOf, dayKey, liveWeekStreak } from '../../engine/daily-challenge';
import { REGION_IDS } from '../../maps/world/world-regions';
import { badgeKey } from '../../ride-progress';

interface BadgeView {
  key: string;
  icon: UiIconName;
  won: boolean;
  /** Progress towards the badge, percent. */
  pct: number;
}

/**
 * The rider's career with grandma: level, totals over all rides and the badges, won or
 * still to win (with how far along each is). Shown on the ride's start screen.
 */
@Component({
  selector: 'app-career-card',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
  templateUrl: './career-card.component.html',
  styleUrl: './career-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareerCardComponent {
  readonly open = signal(false);
  stats!: Career;
  level: Level = levelOf(0);
  badges: BadgeView[] = [];
  wonCount = 0;
  /** Today's challenge: its text key, icon and how far the best ride of the day got. */
  challenge = { key: '', icon: 'flag' as UiIconName, goal: 0, pct: 0, done: false };
  weeks = 0;

  @Input({ required: true }) set career(career: Career) {
    this.stats = career;
    this.level = levelOf(experience(career));
    const routes = REGION_IDS;
    this.badges = BADGES.map((badge) => {
      const won = !!career.badges[badge.id];
      return {
        key: badgeKey(badge.id),
        icon: badge.icon,
        won,
        pct: won ? 100 : Math.floor(badge.progress(career, routes) * 100),
      };
      // Won first, then the closest to being won.
    }).sort((a, b) => Number(b.won) - Number(a.won) || b.pct - a.pct);
    this.wonCount = this.badges.filter((b) => b.won).length;
    const today = new Date();
    const day = dayKey(today);
    const challenge = challengeOf(day);
    const state = career.challenge?.day === day ? career.challenge : null;
    this.challenge = {
      key: challenge.key,
      icon: challenge.icon,
      goal: challenge.goal,
      pct: state?.done ? 100 : Math.floor(Math.min(1, (state?.best ?? 0) / challenge.goal) * 100),
      done: !!state?.done,
    };
    this.weeks = liveWeekStreak(career.weekStreak, career.lastWeek, today);
  }

  /** The hours read "1": the unit is singular. */
  get oneHour(): boolean {
    return Math.round(this.hours * 10) === 10;
  }

  get hours(): number {
    return this.stats.seconds / 3600;
  }
}
