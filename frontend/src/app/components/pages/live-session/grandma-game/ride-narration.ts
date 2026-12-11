import { formatTimeMS } from '../../../shared/format/format.utils';
import type { GameAudio } from './audio/game-audio';
import type { Outfit } from './engine/cookie-jar';
import type { GameNarrator } from './engine/game-narrator';
import type { GameSession, SessionTick } from './engine/game-session';

/**
 * Turns what just happened on the ride into sounds, grandma's lines and toasts. Keeps the
 * game component free of the "when X, say Y" rules.
 */
export class RideNarration {
  private wasBoosting = false;

  /**
   * `onCookies` banks the cookies just won and returns the outfits they unlocked, if any.
   */
  constructor(
    private readonly narrator: GameNarrator,
    private readonly audio: GameAudio,
    private readonly onCookies: (count: number) => Outfit[],
  ) {}

  react(tick: SessionTick, session: GameSession, cadence: number): void {
    const t = tick.race.rideSeconds;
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
    if (tick.race.justFinishedLap) {
      this.audio.lap();
      const lap = tick.play.lapFinished;
      const beaten = lap?.record && lap.previousBest !== null;
      this.narrator.lapDone(
        t,
        !session.map.loop,
        lap ? formatTimeMS(Math.round(lap.seconds)) : null,
        lap && beaten ? formatTimeMS(Math.round(lap.previousBest! - lap.seconds)) : null,
      );
    }
    tick.startedEvents.forEach((e) => {
      this.audio.event(e.kind);
      this.narrator.eventStarted(e, t);
    });
    const boosting = tick.race.rocket > 0;
    if (boosting && !this.wasBoosting) this.audio.rocket();
    this.wasBoosting = boosting;
    this.narrator.cadence(t, cadence);
    this.narrator.update(t, tick.race.mood, session.track.gradientAt(tick.race.riderDist));
  }

  /** Grandma's attacks, the cookies and the streak that multiplies them. */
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
    if (play.cookiesSnatched > 0) this.narrator.cookieSnatched(t);
    if (play.streakLevel > 0) {
      this.audio.bell();
      this.narrator.streakUp(play.streakLevel, t);
    }
    if (play.cookiesCollected <= 0) return;
    if (!play.attackCaught) this.audio.cookie();
    const unlocked = this.onCookies(play.cookiesCollected);
    if (!unlocked.length) return;
    const last = unlocked[unlocked.length - 1];
    this.audio.fanfare();
    this.narrator.outfitUnlocked(last.icon, outfitToastKey(last.id), t);
  }

  private timeClimbs(tick: SessionTick, session: GameSession, t: number): void {
    if (tick.play.climbStarted) {
      const best = session.snapshot().climb?.best ?? null;
      this.narrator.climbStarted(t, best === null ? null : formatTimeMS(Math.round(best)));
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
