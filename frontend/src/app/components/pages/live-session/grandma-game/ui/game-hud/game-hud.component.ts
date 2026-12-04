import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { HudSnapshot } from '../../engine/game-session';
import { MAX_OVERTAKES } from '../../engine/grandma-race';
import { formatTimeMS } from '../../../../../shared/format/format.utils';

export interface GameToast {
  id: number;
  icon: string;
  titleKey: string;
}

/** Race overlay: overtakes, ride stats, power vs target, gap to grandma, event toasts. */
@Component({
  selector: 'app-game-hud',
  standalone: true,
  imports: [DecimalPipe, TranslateModule],
  templateUrl: './game-hud.component.html',
  styleUrl: './game-hud.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameHudComponent {
  @Input({ required: true }) hud!: HudSnapshot;
  @Input() currentPower = 0;
  @Input() targetPower = 0;
  @Input() toast: GameToast | null = null;
  @Input() lapsTotal: number | null = null;

  readonly overtakeSlots = Array.from({ length: MAX_OVERTAKES }, (_, i) => i);

  get inZone(): string {
    return formatTimeMS(Math.floor(this.hud.inZoneSeconds));
  }

  get absGap(): number {
    return Math.abs(this.hud.gap);
  }
}
