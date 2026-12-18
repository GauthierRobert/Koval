import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { formatTimeHMS } from '../../../../../shared/format/format.utils';
import { BADGES } from '../../engine/career';
import { badgeKey, type RideOutcome } from '../../ride-progress';

/** The ride with grandma in a few numbers, shown with the workout summary when it ends. */
@Component({
  selector: 'app-game-recap',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './game-recap.component.html',
  styleUrl: './game-recap.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameRecapComponent {
  @Input({ required: true }) recap!: RideOutcome;

  /** Badges won on this ride, with their icon. */
  get badges(): { key: string; icon: (typeof BADGES)[number]['icon'] }[] {
    return BADGES.filter((b) => this.recap.badges.includes(b.id)).map((b) => ({
      key: badgeKey(b.id),
      icon: b.icon,
    }));
  }

  get bestStreak(): string {
    return formatTimeHMS(Math.floor(this.recap.bestStreak));
  }

  get ghostGap(): number {
    return Math.round(Math.abs(this.recap.ghostLead ?? 0));
  }
}
