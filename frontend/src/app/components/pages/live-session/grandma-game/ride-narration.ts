import { formatTimeMS } from '../../../shared/format/format.utils';
import type { GameAudio } from './audio/game-audio';
import type { Badge } from './engine/career';
import type { Outfit } from './engine/outfits';
import type { Challenge } from './engine/daily-challenge';
import type { GameNarrator } from './engine/game-narrator';
import type { GameSession, SessionTick } from './engine/game-session';
import { bannerAhead, RideStage } from './engine/workout-stage';
import { climbText, monumentClimb } from './maps/world/monument-climbs';
import { decimalIn } from './game-typography';
import { badgeKey } from './ride-progress';

/** The screens where the toasts sit in the sky her bubble uses (see the HUD's styles). */
const SMALL_SCREEN = '(max-width: 560px), (max-height: 540px)';

function skyIsShared(): boolean {
  return typeof matchMedia === 'function' && matchMedia(SMALL_SCREEN).matches;
}

/**
 * Turns what just happened on the ride into sounds, grandma's lines and toasts. Keeps the
 * game component free of the "when X, say Y" rules.
 */
export class RideNarration {
  private wasBoosting = false;
  private speech: { key: string; text: string } | null = null;

  /** `lang`: the language the ride is shown in, for the numbers written in toasts. */
  constructor(
    private readonly narrator: GameNarrator,
    private readonly audio: GameAudio,
    private readonly lang: () => string | null = () => null,
  ) {
    narrator.oneAtATime = skyIsShared;
  }

  /** `pausedFor`: seconds this step stood still for (0 while riding). */
  react(tick: SessionTick, session: GameSession, cadence: number, pausedFor = 0): void {
    const t = tick.race.rideSeconds;
    if (pausedFor > 0) this.narrator.wait(pausedFor);
    this.playGames(tick, t);
    this.timeClimbs(tick, session, t);
    if (tick.play.ghostPassed) {
      this.audio.bell();
      this.narrator.ghostPassed(t);
    }
    if (tick.play.ghostLost) this.narrator.ghostLost(t);
    if (tick.race.justRegrouped) {
      this.audio.bell();
      this.narrator.regrouped(t);
    }
    tick.startedEvents.forEach((e) => {
      this.audio.event(e.kind);
      this.narrator.eventStarted(e, t);
    });
    const boosting = tick.race.rocket > 0;
    if (boosting && !this.wasBoosting) this.audio.rocket();
    this.wasBoosting = boosting;
    this.narrator.cadence(t, cadence);
    this.narrator.update(
      t,
      tick.race.mood,
      session.track.gradientAt(tick.race.riderDist),
      tick.attack.phase !== 'idle',
    );
  }

  /** Grandma's current line in the rider's language: translated once per line, not per frame. */
  spoken(translate: (key: string) => string): string | null {
    const key = this.narrator.quoteKey;
    if (!key) return (this.speech = null);
    if (this.speech?.key !== key) this.speech = { key, text: translate(key) };
    return this.speech.text;
  }

  /** A new workout block: grandma says what kind of road it is. */
  blockStarted(stage: RideStage | null, now: number): void {
    if (stage) this.narrator.say(`GRANDMA_GAME.STAGE_SAY_${stage.kind.toUpperCase()}`, now, 6);
  }

  /** The banner across the road where the workout block ends, named after what comes next. */
  banner(
    stage: RideStage | null,
    speed: number,
    translate: (key: string) => string,
  ): { ahead: number; label: string } | null {
    const ahead = bannerAhead(stage, speed);
    if (ahead === null || !stage) return null;
    const key = stage.next ? `STAGE_KIND_${stage.next.toUpperCase()}` : 'STAGE_FINISH';
    const label = translate(`GRANDMA_GAME.${key}`);
    return { ahead, label: label.toLocaleUpperCase(this.lang() ?? undefined) };
  }

  /** Announces what the ride so far just won: an outfit, today's challenge, a new badge. */
  announce(
    won: readonly Badge[],
    challengeWon: boolean,
    unlocked: readonly Outfit[],
    now: number,
  ): void {
    const outfit = unlocked[unlocked.length - 1];
    if (outfit) {
      this.audio.fanfare();
      this.narrator.outfitUnlocked(outfit.icon, outfitToastKey(outfit.id), now);
    }
    if (challengeWon) {
      this.audio.fanfare();
      this.narrator.notice('trophy', 'GRANDMA_GAME.TOAST_CHALLENGE_DONE', now);
    }
    const badge = won[won.length - 1];
    if (!badge) return;
    this.audio.fanfare();
    this.narrator.badgeWon(badge.icon, `GRANDMA_GAME.BADGE_${badgeKey(badge.id)}_NAME`, now);
  }

  /** The line the ride opens on, and today's challenge while it is still open. */
  welcome(challenge: Challenge | null): void {
    this.narrator.welcome(0);
    if (challenge)
      this.narrator.notice(
        challenge.icon,
        'GRANDMA_GAME.TOAST_CHALLENGE_TODAY',
        0,
        'GRANDMA_GAME.CHALLENGE_' + challenge.key,
      );
  }

  /** Grandma's attacks. */
  private playGames(tick: SessionTick, t: number): void {
    const play = tick.play;
    if (play.attackStarted) {
      this.audio.attack();
      this.narrator.attackStarted(t);
    }
    if (play.attackCaught) {
      this.audio.fanfare();
      this.narrator.attackCaught(t);
    }
    if (play.attackEscaped) this.narrator.attackEscaped(t);
  }

  private get decimal(): (n: number) => string {
    const lang = this.lang() ?? 'en';
    return (n) => decimalIn(lang, n);
  }

  private timeClimbs(tick: SessionTick, session: GameSession, t: number): void {
    if (tick.play.climbStarted) {
      const status = session.snapshot().climb;
      const best = status?.best ?? null;
      const id = status ? session.climbs[status.index]?.id : undefined;
      const famous = id ? monumentClimb(id) : null;
      this.narrator.climbStarted(
        t,
        best === null ? null : formatTimeMS(Math.round(best)),
        famous ? { name: famous.name, ...climbText(famous, this.decimal) } : undefined,
      );
    }
    const done = tick.play.climbFinished;
    if (!done) return;
    const time = formatTimeMS(Math.round(done.seconds));
    const delta =
      done.previousBest === null
        ? null
        : formatTimeMS(Math.round(Math.abs(done.seconds - done.previousBest)));
    if (done.record && delta) this.audio.fanfare();
    this.narrator.climbFinished(t, done.record, time, delta);
  }
}

function outfitToastKey(id: string): string {
  return 'GRANDMA_GAME.TOAST_OUTFIT_' + id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}
