import { ChangeDetectionStrategy, Component, HostBinding, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { UiIconName } from '../../../../../shared/icon/ui-icon.shapes';
import { HudSnapshot } from '../../engine/game-session';
import type { RideStage } from '../../engine/workout-stage';
import { ATTACK_GAP_M, CAUGHT_GAP_M } from '../../engine/grandma-attack';
import { MAX_LEAD } from '../../engine/grandma-race';
import { formatTimeMS } from '../../../../../shared/format/format.utils';

export interface GameToast {
  id: number;
  icon: UiIconName;
  titleKey: string;
  params?: Record<string, string | number>;
  /** A key translated first and given to the title as its `name` placeholder. */
  nameKey?: string;
}

/** Gauge spans 0 to 150 % of the target; the target band sits between 95 and 115 %. */
const GAUGE_SPAN = 1.5;

/**
 * Ride overlay, like a broadcast: the power panel (top left) with a coaching chip, the ride
 * stat strip (top centre) and the companion card (top right) that tells where grandma rides
 * and how long you have ridden side by side.
 */
@Component({
  selector: 'app-game-hud',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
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
  /** Cookies still needed for grandma's next outfit (null: she has them all). */
  @Input() cookiesToNext: number | null = null;
  @Input() ghostShown = true;
  /** The workout block being ridden, as a stretch of road; null on a free ride. */
  @Input() stage: RideStage | null = null;
  /** The workout is paused (and has started): a veil says so. */
  @Input() paused = false;
  /** Only the power panel, the attack and the toasts: the road to yourself. */
  @HostBinding('class.minimal') @Input() minimal = false;

  /** Progress of the on-target streak towards the next cookie multiplier, in percent. */
  get streakPct(): number {
    return Math.round(this.hud.streak.progress * 100);
  }

  /** Metres between you and your ghost, whichever is ahead. */
  get ghostGap(): number {
    return Math.round(Math.abs(this.hud.ghost?.gap ?? 0));
  }

  readonly bandStart = (0.95 / GAUGE_SPAN) * 100;
  readonly bandWidth = ((1.15 - 0.95) / GAUGE_SPAN) * 100;
  readonly closeStart = (0.85 / GAUGE_SPAN) * 100;
  readonly closeWidth = ((0.95 - 0.85) / GAUGE_SPAN) * 100;

  get rideTime(): string {
    return formatTimeMS(Math.floor(this.hud.rideSeconds));
  }

  get togetherTime(): string {
    return formatTimeMS(Math.floor(this.hud.togetherSeconds));
  }

  /** Share of the ride spent side by side, in percent. */
  get togetherShare(): number {
    if (this.hud.rideSeconds < 1) return 100;
    return Math.round((this.hud.togetherSeconds / this.hud.rideSeconds) * 100);
  }

  get attackTimeLeft(): string {
    return formatTimeMS(Math.ceil(this.hud.attack.timeLeft));
  }

  /** How much of the attack gap is closed, for the banner's progress bar. */
  get attackClosedPct(): number {
    if (this.hud.attack.phase !== 'chase') return 0;
    const closed = 1 - (this.hud.attack.gap - CAUGHT_GAP_M) / (ATTACK_GAP_M - CAUGHT_GAP_M);
    return Math.round(Math.min(1, Math.max(0, closed)) * 100);
  }

  get leadMetres(): number {
    return Math.max(0, Math.round(this.hud.lead));
  }

  /** Needle position on the power gauge, in percent of its width. */
  get gaugePct(): number {
    if (this.targetPower <= 0) return Math.min(100, (this.currentPower / 400) * 100);
    return Math.min(100, (this.currentPower / this.targetPower / GAUGE_SPAN) * 100);
  }

  /** Grandma's marker on the proximity bar: beside you on the left, ahead to the right. */
  get grandmaPct(): number {
    const lead = Math.max(0, Math.min(MAX_LEAD, this.hud.lead));
    return 26 + (lead / MAX_LEAD) * 64;
  }
}
