import { formatTimeHMS } from '../../../shared/format/format.utils';
import type { GameAudio } from './audio/game-audio';
import type { Badge } from './engine/career';
import type { Outfit } from './engine/outfits';
import type { Challenge } from './engine/daily-challenge';
import type { GameNarrator } from './engine/game-narrator';
import { WonderId, wonderKey, wonderPool } from './engine/wonders';
import { Moment, placesOf } from './engine/quote-situations';
import type { QuotePool } from './engine/grandma-quotes';
import type { GameSession, SessionTick } from './engine/game-session';
import { bannerAhead, RideStage, StageClock, toBanner } from './engine/workout-stage';
import { climbText, monumentClimb } from './maps/world/monument-climbs';
import { decimalIn } from './game-typography';
import { badgeKey } from './ride-progress';
import type { Banner } from './sketch/sketch-world';

/** The screens where the toasts sit in the sky her bubble uses (see the HUD's styles). */
const SMALL_SCREEN = '(max-width: 560px), (max-height: 540px)';

/** The lights the sun shines in, and those of the end of the day. */
const SUNNY: ReadonlySet<string> = new Set(['day', 'morning', 'golden']);
const EVENING: ReadonlySet<string> = new Set(['golden', 'dusk']);
/** The last stretch of the workout, when the flamme rouge would hang over the road, seconds. */
const LAST_STRETCH_S = 90;

function skyIsShared(): boolean {
  return typeof matchMedia === 'function' && matchMedia(SMALL_SCREEN).matches;
}

/**
 * Turns what just happened on the ride into sounds, grandma's lines and toasts. Keeps the
 * game component free of the "when X, say Y" rules.
 */
export class RideNarration {
  private wasBoosting = false;
  /** The light the ride is ridden under. */
  private ambiance = '';
  /** The finish line of the workout is less than `LAST_STRETCH_S` away. */
  private lastStretch = false;
  private speech: { key: string; text: string } | null = null;
  private readonly clock = new StageClock();
  private finished = false;
  /** The last block is on and its line is still further than the last stretch. */
  private farOut = false;

  /** `lang`: the language the ride is shown in, for the numbers written in toasts. */
  constructor(
    private readonly narrator: GameNarrator,
    private readonly audio: GameAudio,
    private readonly lang: () => string | null = () => null,
    /** The words of a key in that language: long lines stay up longer. */
    read?: (key: string) => string,
  ) {
    narrator.oneAtATime = skyIsShared;
    if (read) narrator.textOf = read;
  }

  /**
   * `pausedFor`: seconds this step stood still for (0 while riding). `stage`: the workout
   * block being ridden, for the finish line of the last one.
   */
  react(
    tick: SessionTick,
    session: GameSession,
    cadence: number,
    pausedFor = 0,
    stage: RideStage | null = null,
  ): void {
    const t = tick.race.rideSeconds;
    if (pausedFor > 0) this.narrator.wait(pausedFor);
    this.finishLine(stage, t);
    this.playGames(tick, t);
    this.timeClimbs(tick, session, t);
    if (tick.play.ghostPassed) {
      this.audio.bell();
      this.narrator.ghostPassed(t);
    }
    if (tick.play.ghostLost) this.narrator.ghostLost(t);
    if (tick.play.ghostParted) this.narrator.notice('ghost', 'GRANDMA_GAME.TOAST_GHOST_PARTED', t);
    if (tick.race.justRegrouped) {
      this.audio.bell();
      this.narrator.regrouped(t);
    }
    // After a long gap between two steps, what is already over is not announced; past the
    // finish line nothing new is: those seconds are for the finish.
    const event = tick.startedEvents.filter((e) => e.endsAt > t).pop();
    if (event && !this.finished) {
      this.audio.event(event.kind);
      this.narrator.eventStarted(event, t);
    }
    const boosting = tick.race.rocket > 0;
    if (boosting && !this.wasBoosting) this.audio.rocket();
    this.wasBoosting = boosting;
    this.narrator.cadence(t, cadence);
    const running = (kind: string) => tick.events.some((e) => e.kind === kind);
    const here = this.surroundings(session, running('rain'));
    this.narrator.update(
      t,
      tick.race.mood,
      session.track.gradientAt(tick.race.riderDist),
      tick.attack.phase !== 'idle',
      {
        ...here,
        // Under the sea the "wind" is a current, and nothing she says of the wind fits it.
        wind: running('headwind') && here.sky,
        cobbles: tick.surface > 1,
        finish: this.lastStretch,
      },
    );
  }

  /** The country the ride is in, its light and its weather, for the lines that speak of them. */
  private surroundings(session: GameSession, rain = false): Partial<Moment> & { sky: boolean } {
    const places = placesOf(session.track.regionAt(session.race.riderDist));
    return {
      ...places,
      rain: rain && places.sky,
      sun: SUNNY.has(this.ambiance) && !rain && places.sky,
      morning: this.ambiance === 'morning',
      evening: EVENING.has(this.ambiance),
    };
  }

  /** Grandma's current line in the rider's language: translated once per line, not per frame. */
  spoken(translate: (key: string) => string): string | null {
    const key = this.narrator.quoteKey;
    if (!key) return (this.speech = null);
    if (this.speech?.key !== key) this.speech = { key, text: translate(key) };
    return this.speech.text;
  }

  /** A new workout block: grandma says what kind of effort it asks for. */
  blockStarted(stage: RideStage | null, now: number): void {
    if (stage) this.narrator.sayFrom(`STAGE_${stage.kind.toUpperCase()}` as QuotePool, now, 6);
  }

  /**
   * The banner across the road where the workout block ends, named after what comes next;
   * the last one is the finish line, crossed a few seconds before the end (`FINISH_BEAT_S`).
   */
  banner(
    stage: RideStage | null,
    race: { riderSpeed: number; rideSeconds: number },
    translate: (key: string) => string,
  ): Banner | null {
    if (!stage) return null;
    const ahead = bannerAhead(stage, race.riderSpeed, this.clock.left(stage, race.rideSeconds));
    if (ahead === null) return null;
    const key = stage.next ? `STAGE_KIND_${stage.next.toUpperCase()}` : 'STAGE_FINISH';
    const label = translate(`GRANDMA_GAME.${key}`);
    return {
      ahead,
      label: label.toLocaleUpperCase(this.lang() ?? undefined),
      paint: paintOf(stage, translate),
    };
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

  /** A wonder comes in sight: a word from her; its name, softly, only the `first` time ever. */
  wonder(id: WonderId, first: boolean, now: number): void {
    this.narrator.sayFrom(wonderPool(id), now, 7);
    if (!first) return;
    this.audio.bell();
    this.narrator.notice(
      'sparkles',
      'GRANDMA_GAME.TOAST_WONDER',
      now,
      `GRANDMA_GAME.WONDER_${wonderKey(id)}_NAME`,
    );
  }

  /**
   * The line the ride opens on, and today's challenge while it is still open. `ambiance`:
   * the light the ride is ridden under (her lines about the sunshine wait for some).
   * `ride`: the ride that opens; one picked up after a reload gets no second welcome.
   */
  welcome(challenge: Challenge | null, ambiance = '', ride?: GameSession): void {
    this.ambiance = ambiance;
    if (ride) this.narrator.around = this.surroundings(ride);
    const resumedAt = ride?.race.rideSeconds ?? 0;
    // Back where it was after a reload: no second welcome, the challenge was told already.
    if (resumedAt > 0) return this.narrator.sayFrom('RESUMED', resumedAt, 6);
    this.narrator.welcome(0);
    if (challenge)
      this.narrator.notice(
        challenge.icon,
        'GRANDMA_GAME.TOAST_CHALLENGE_TODAY',
        0,
        'GRANDMA_GAME.CHALLENGE_' + challenge.key,
        { goal: challenge.goal },
      );
  }

  /** Crossing the finish line of the workout: a fanfare, a toast and a word from grandma. */
  private finishLine(stage: RideStage | null, t: number): void {
    const toLine = stage && !stage.next ? toBanner(stage, this.clock.left(stage, t)) : Infinity;
    const crossed = toLine <= 0;
    // The last stretch, entered from further out: a word kept for it, if she has one left.
    const closing = toLine > 0 && toLine <= LAST_STRETCH_S;
    if (closing && !this.lastStretch && this.farOut)
      this.narrator.sayOf('finish', 'REFERENCE', t, 6);
    this.farOut = toLine > LAST_STRETCH_S && toLine < Infinity;
    this.lastStretch = closing;
    if (crossed && !this.finished) {
      this.audio.fanfare();
      this.narrator.sayFrom('FINISH', t, 6);
      this.narrator.notice('flag', 'GRANDMA_GAME.TOAST_FINISH', t);
    }
    // A block made longer after the line puts another one up the road.
    this.finished = crossed;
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
        best === null ? null : formatTimeHMS(Math.round(best)),
        famous
          ? { name: famous.name, ...climbText(famous, this.decimal), stars: famous.pave }
          : undefined,
      );
    }
    const done = tick.play.climbFinished;
    if (!done) return;
    const doneId = session.climbs[done.index]?.id;
    const sector = !!doneId && !!monumentClimb(doneId).pave;
    const time = formatTimeHMS(Math.round(done.seconds));
    const delta =
      done.previousBest === null
        ? null
        : formatTimeHMS(Math.round(Math.abs(done.seconds - done.previousBest)));
    if (done.record && delta) this.audio.fanfare();
    this.narrator.climbFinished(t, done.record, time, delta, sector ? 'SECTOR' : 'CLIMB');
  }
}

function outfitToastKey(id: string): string {
  return 'GRANDMA_GAME.TOAST_OUTFIT_' + id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}

/**
 * What the next block asks, painted on the road past the banner: "95%", "80→110%"; null at
 * the finish or when the next block has no target.
 */
export function paintOf(stage: RideStage, translate: (key: string) => string): string | null {
  const next = stage.nextTarget;
  if (!next || next.percent == null) return null;
  const words =
    next.from != null
      ? translate('GRANDMA_GAME.STAGE_RAMP')
          .replace('{{from}}', String(next.from))
          .replace('{{to}}', String(next.percent))
      : translate('GRANDMA_GAME.PERCENT').replace('{{value}}', String(next.percent));
  return words;
}
