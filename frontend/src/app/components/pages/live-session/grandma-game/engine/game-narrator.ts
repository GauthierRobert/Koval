import { GrandmaMood } from './grandma-race';
import { MOOD_POOLS, QuoteBag, QuotePool, ROAST_MOODS, terrainPool } from './grandma-quotes';
import { ActiveEvent, EventKind } from './race-events';

/** Decides what grandma says and which toast is shown, from what happens on the ride. */

export interface NarratorToast {
  id: number;
  icon: string;
  titleKey: string;
}

export const EVENT_ICONS: Record<EventKind, string> = {
  cows: '🐄',
  sheep: '🐑',
  geese: '🪿',
  iceCream: '🍦',
  selfie: '🤳',
  cat: '🐈',
  puncture: '🛞',
  seagull: '🐦',
  tractor: '🚜',
  tailwind: '🍃',
  headwind: '🌬️',
  rain: '🌧️',
  balloon: '🎈',
  marmots: '🦫',
  spectators: '📣',
};

/** How long a line stays in her speech bubble. */
const SPEAK_S = 6;
/** Silence after a line before she chats again on her own. */
const QUIET_S = 40;
/** A change of mood (you fade, you overdo it) gets a reaction, but not more often than this. */
const MOOD_GAP_S = 25;
const TOAST_S = 4.5;
/** Every n-th line she quotes (and mangles) a cult movie. */
const MOVIE_EVERY = 3;

const eventKey = (kind: EventKind) => kind.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

/**
 * Grandma talks in short bursts: a line for a few seconds, then her bubble disappears and she
 * keeps quiet for a while. Race events and laps always get a line; mood changes, regrouping and
 * new intervals only when she has not spoken recently (their toast still shows).
 */
export class GameNarrator {
  /** What she is saying now; null while she is quiet (no bubble). */
  quoteKey: string | null = null;
  toast: NarratorToast | null = null;
  private readonly bag: QuoteBag;
  private talkingUntil = 0;
  private toastUntil = 0;
  private nextChatAt = 0;
  private lastSpokeAt = -Infinity;
  private lastMood: GrandmaMood = 'together';
  private rotations = 0;
  private nextToastId = 1;

  constructor(random: () => number = Math.random) {
    this.bag = new QuoteBag(random);
  }

  /** Call every frame with the current ride time, grandma's mood and the road gradient. */
  update(now: number, mood: GrandmaMood, gradient = 0): void {
    if (this.toast && now >= this.toastUntil) this.toast = null;
    if (now < this.talkingUntil) return;
    this.quoteKey = null;
    const moodChanged = mood !== this.lastMood;
    if (moodChanged && now - this.lastSpokeAt >= MOOD_GAP_S) {
      this.lastMood = mood;
      this.say(this.bag.draw(MOOD_POOLS[mood]), now, SPEAK_S);
    } else if (now >= this.nextChatAt) {
      this.lastMood = mood;
      this.say(this.bag.draw(this.nextPool(mood, gradient)), now, SPEAK_S);
    }
  }

  eventStarted(event: ActiveEvent, now: number): void {
    const key = eventKey(event.kind);
    this.say(
      `GRANDMA_GAME.EVENT_QUOTE_${key}`,
      now,
      Math.min(SPEAK_S, event.endsAt - event.startedAt),
    );
    this.show(EVENT_ICONS[event.kind], `GRANDMA_GAME.EVENT_${key}`, now);
  }

  regrouped(now: number): void {
    this.sayIfQuiet('GRANDMA_GAME.QUOTE_REGROUP', now);
    this.show('🤝', 'GRANDMA_GAME.TOAST_REGROUPED', now);
  }

  lapDone(now: number, finishedPointToPoint: boolean): void {
    this.say(
      finishedPointToPoint ? 'GRANDMA_GAME.QUOTE_FINISH_LINE' : 'GRANDMA_GAME.QUOTE_LAP',
      now,
      5,
    );
    this.show(
      '🏁',
      finishedPointToPoint ? 'GRANDMA_GAME.TOAST_FINISH_LINE' : 'GRANDMA_GAME.TOAST_LAP',
      now,
    );
  }

  newInterval(now: number): void {
    this.sayIfQuiet('GRANDMA_GAME.QUOTE_INTERVAL', now);
    this.show('⏱️', 'GRANDMA_GAME.TOAST_NEW_INTERVAL', now);
  }

  welcome(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_WELCOME', now, SPEAK_S);
  }

  say(quoteKey: string, now: number, seconds: number): void {
    this.quoteKey = quoteKey;
    this.talkingUntil = now + seconds;
    this.nextChatAt = now + seconds + QUIET_S;
    this.lastSpokeAt = now;
  }

  show(icon: string, titleKey: string, now: number): void {
    this.toast = { id: this.nextToastId++, icon, titleKey };
    this.toastUntil = now + TOAST_S;
  }

  private sayIfQuiet(quoteKey: string, now: number): void {
    if (now - this.lastSpokeAt >= MOOD_GAP_S) this.say(quoteKey, now, 5);
  }

  /** Movie line every few lines; a roast when the rider lags; else the climb/descent, or her mood. */
  private nextPool(mood: GrandmaMood, gradient: number): QuotePool {
    this.rotations++;
    if (this.rotations % MOVIE_EVERY === 0) return 'MOVIE';
    if (ROAST_MOODS.has(mood) && this.rotations % 2 === 0) return 'ROAST';
    const terrain = terrainPool(gradient);
    if (terrain && mood !== 'waiting' && this.rotations % 2 === 1) return terrain;
    return MOOD_POOLS[mood];
  }
}
