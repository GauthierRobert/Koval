import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { HudSnapshot } from '../../engine/game-session';
import { MAX_GAP, MAX_OVERTAKES } from '../../engine/grandma-race';
import { formatTimeMS } from '../../../../../shared/format/format.utils';

export interface GameToast {
  id: number;
  icon: string;
  titleKey: string;
}

/** Gauge spans 0 to 150 % of the target; the target band sits between 95 and 115 %. */
const GAUGE_SPAN = 1.5;

/**
 * Race overlay in three bands, like a broadcast: the power panel (top left), the ride
 * stat strip (top centre), the race board (top right) and the duel bar (bottom centre)
 * that shows where grandma is relative to you.
 */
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
  @Input() cadence = 0;
  @Input() heartRate = 0;
  @Input() toast: GameToast | null = null;

  readonly overtakeSlots = Array.from({ length: MAX_OVERTAKES }, (_, i) => i);
  readonly bandStart = (0.95 / GAUGE_SPAN) * 100;
  readonly bandWidth = ((1.15 - 0.95) / GAUGE_SPAN) * 100;
  readonly closeStart = (0.85 / GAUGE_SPAN) * 100;
  readonly closeWidth = ((0.95 - 0.85) / GAUGE_SPAN) * 100;

  get inZone(): string {
    return formatTimeMS(Math.floor(this.hud.inZoneSeconds));
  }

  get rideTime(): string {
    return formatTimeMS(Math.floor(this.hud.rideSeconds));
  }

  get absGap(): number {
    return Math.abs(this.hud.gap);
  }

  /** Needle position on the power gauge, in percent of its width. */
  get gaugePct(): number {
    if (this.targetPower <= 0) return Math.min(100, (this.currentPower / 400) * 100);
    return Math.min(100, (this.currentPower / this.targetPower / GAUGE_SPAN) * 100);
  }

  /** Grandma's marker on the duel bar: centre is level, left is behind you. */
  get grandmaPct(): number {
    const g = Math.max(-MAX_GAP, Math.min(MAX_GAP, this.hud.gap));
    return 50 - (g / MAX_GAP) * 46;
  }
}
