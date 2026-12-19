import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  HostBinding,
  inject,
  Input,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { UiIconName } from '../../../../../shared/icon/ui-icon.shapes';
import { HudSnapshot } from '../../engine/game-session';
import type { RideStage, StageTarget } from '../../engine/workout-stage';
import { ATTACK_GAP_M, CAUGHT_GAP_M } from '../../engine/grandma-attack';
import { CLOSE_FROM, MAX_LEAD, ZONE_FROM, ZONE_TO } from '../../engine/grandma-race';
import { formatTimeHMS, formatTimeMS } from '../../../../../shared/format/format.utils';
import { numbersWithUnits } from '../../game-typography';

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
  @Input() ghostShown = true;
  /** The workout block being ridden, as a stretch of road; null on a free ride. */
  @Input() stage: RideStage | null = null;
  /** The workout is paused (and has started): a veil says so. */
  @HostBinding('class.is-paused') @Input() paused = false;
  /** Only the power panel, the attack and the toasts: the road to yourself. */
  @HostBinding('class.minimal') @Input() minimal = false;
  /** The essentials: the stats and grandma's card without its extras (time together, ghost). */
  @HostBinding('class.standard') @Input() standard = false;
  /** A hard block is ridden: the power panel alone, its figures larger (see `isHardEffort`). */
  @HostBinding('class.focus') @Input() focus = false;

  private readonly translate = inject(TranslateService);

  private readonly toastEl = viewChild<ElementRef<HTMLElement>>('toastEl');

  constructor() {
    // How far down a toast reaches, as `--toast-bottom` on the game: grandma's words, drawn
    // in the picture, stay under it (see the game's styles).
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const toast = this.toastEl()?.nativeElement;
      const game = host.parentElement;
      if (!toast || !game || typeof ResizeObserver === 'undefined') return;
      // Written on the next frame: the line it moves is itself watched for its size.
      let frame = 0;
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() =>
          game.style.setProperty('--toast-bottom', `${toast.offsetTop + toast.offsetHeight}px`),
        );
      });
      observer.observe(toast);
      onCleanup(() => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        game.style.removeProperty('--toast-bottom');
      });
    });
  }

  /** The toast's words; a figure stays on the line of its unit ("2.1 km", "5 stars"). */
  get toastText(): string {
    const toast = this.toast;
    if (!toast) return '';
    const params = toast.nameKey
      ? { name: this.translate.instant(toast.nameKey, toast.params) }
      : toast.params;
    return numbersWithUnits(this.translate.instant(toast.titleKey, params));
  }

  /**
   * What comes after the block being ridden, and in how long: "Next: 95% · 3:00" and
   * "in 0:12" (kept apart: on a narrow card the first gives way, never the countdown).
   * Null on a free ride, or when the block lasts until it is skipped.
   */
  get nextLine(): { what: string; when: string } | null {
    const stage = this.stage;
    if (!stage || !Number.isFinite(stage.remainingS)) return null;
    const time = formatTimeMS(Math.ceil(stage.remainingS));
    const when = this.translate.instant('GRANDMA_GAME.STAGE_IN', { time });
    const what = stage.nextTarget
      ? this.translate.instant('GRANDMA_GAME.STAGE_NEXT', {
          what: this.targetText(stage.nextTarget),
        })
      : this.translate.instant('GRANDMA_GAME.STAGE_FINISH');
    return { what: numbersWithUnits(what), when };
  }

  /** The next block starts within ten seconds: the line says so louder. */
  get nextSoon(): boolean {
    const left = this.stage?.remainingS ?? Infinity;
    return Number.isFinite(left) && left <= 10;
  }

  /** "95% · 3:00", "80→110% · 2:00", "free": the target first, it matters most. */
  private targetText(target: StageTarget): string {
    const duration = target.seconds ? formatTimeMS(target.seconds) : null;
    const percent =
      target.percent == null
        ? null
        : target.from != null
          ? this.translate.instant('GRANDMA_GAME.STAGE_RAMP', {
              from: target.from,
              to: target.percent,
            })
          : this.translate.instant('GRANDMA_GAME.PERCENT', { value: target.percent });
    if (!percent) return this.translate.instant('GRANDMA_GAME.STAGE_TARGET_FREE');
    return duration
      ? this.translate.instant('GRANDMA_GAME.STAGE_TARGET_AT', { duration, percent })
      : percent;
  }

  /** Metres between you and your ghost, whichever is ahead. */
  get ghostGap(): number {
    return Math.round(Math.abs(this.hud.ghost?.gap ?? 0));
  }

  readonly bandStart = (ZONE_FROM / GAUGE_SPAN) * 100;
  readonly bandWidth = ((ZONE_TO - ZONE_FROM) / GAUGE_SPAN) * 100;
  readonly closeStart = (CLOSE_FROM / GAUGE_SPAN) * 100;
  readonly closeWidth = ((ZONE_FROM - CLOSE_FROM) / GAUGE_SPAN) * 100;

  /** `45:10`, and `1:50:15` past the hour (never `110:15`). */
  get rideTime(): string {
    return formatTimeHMS(Math.floor(this.hud.rideSeconds));
  }

  get togetherTime(): string {
    return formatTimeHMS(Math.floor(this.hud.togetherSeconds));
  }

  /** Share of the ride spent side by side, in percent. */
  get togetherShare(): number {
    return this.hud.rideSeconds < 1 ? 100 : this.hud.togetherPct;
  }

  /** What her attack asks of the rider, as a key; null while she is not attacking. */
  get attackTitleKey(): string | null {
    const phase = this.hud.attack.phase;
    if (phase === 'idle') return null;
    return phase === 'sprint' ? 'GRANDMA_GAME.ATTACK_SPRINT' : 'GRANDMA_GAME.ATTACK_CHASE';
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
