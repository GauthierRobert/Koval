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

const QUOTE_ROTATE_S = 7;
const TOAST_S = 4.5;
/** Every n-th rotation she quotes (and mangles) a cult movie. */
const MOVIE_EVERY = 3;
/** Quiet time between two "that cookie was yours" remarks. */
const SNATCH_QUIET_S = 30;

const eventKey = (kind: EventKind) => kind.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

export class GameNarrator {
  quoteKey = 'GRANDMA_GAME.QUOTE_WELCOME';
  toast: NarratorToast | null = null;
  private readonly bag: QuoteBag;
  private quoteUntil = 0;
  private overrideUntil = 0;
  private toastUntil = 0;
  private lastMood: GrandmaMood = 'together';
  private rotations = 0;
  private nextToastId = 1;
  private snatchQuietUntil = 0;

  constructor(random: () => number = Math.random) {
    this.bag = new QuoteBag(random);
  }

  /** Call every frame with the current ride time, grandma's mood and the road gradient. */
  update(now: number, mood: GrandmaMood, gradient = 0): void {
    if (this.toast && now >= this.toastUntil) this.toast = null;
    if (now < this.overrideUntil) return;
    const moodChanged = mood !== this.lastMood;
    if (!moodChanged && now < this.quoteUntil) return;
    this.lastMood = mood;
    this.quoteKey = this.bag.draw(moodChanged ? MOOD_POOLS[mood] : this.nextPool(mood, gradient));
    this.quoteUntil = now + QUOTE_ROTATE_S;
  }

  eventStarted(event: ActiveEvent, now: number): void {
    const key = eventKey(event.kind);
    this.say(`GRANDMA_GAME.EVENT_QUOTE_${key}`, now, Math.min(8, event.endsAt - event.startedAt));
    this.show(EVENT_ICONS[event.kind], `GRANDMA_GAME.EVENT_${key}`, now);
  }

  regrouped(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_REGROUP', now, 5);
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
    this.say('GRANDMA_GAME.QUOTE_INTERVAL', now, 4);
    this.show('⏱️', 'GRANDMA_GAME.TOAST_NEW_INTERVAL', now);
  }

  attackStarted(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_ATTACK', now, 7);
    this.show('🚀', 'GRANDMA_GAME.TOAST_ATTACK', now);
  }

  attackCaught(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_ATTACK_CAUGHT', now, 6);
    this.show('🏅', 'GRANDMA_GAME.TOAST_ATTACK_CAUGHT', now);
  }

  attackEscaped(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_ATTACK_ESCAPED', now, 6);
    this.show('💨', 'GRANDMA_GAME.TOAST_ATTACK_ESCAPED', now);
  }

  /** She eats one of your cookies: said at most every half minute, never over a toast. */
  cookieSnatched(now: number): void {
    if (now < this.snatchQuietUntil || now < this.overrideUntil) return;
    this.snatchQuietUntil = now + SNATCH_QUIET_S;
    this.say('GRANDMA_GAME.QUOTE_COOKIE_SNATCHED', now, 5);
  }

  outfitUnlocked(icon: string, titleKey: string, now: number): void {
    this.say('GRANDMA_GAME.QUOTE_OUTFIT', now, 6);
    this.show(icon, titleKey, now);
  }

  welcome(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_WELCOME', now, 6);
  }

  say(quoteKey: string, now: number, seconds: number): void {
    this.quoteKey = quoteKey;
    this.overrideUntil = now + seconds;
    this.quoteUntil = now + seconds;
  }

  show(icon: string, titleKey: string, now: number): void {
    this.toast = { id: this.nextToastId++, icon, titleKey };
    this.toastUntil = now + TOAST_S;
  }

  /** Movie line every few rotations; a roast when the rider lags; else the climb/descent, or her mood. */
  private nextPool(mood: GrandmaMood, gradient: number): QuotePool {
    this.rotations++;
    if (this.rotations % MOVIE_EVERY === 0) return 'MOVIE';
    if (ROAST_MOODS.has(mood) && this.rotations % 2 === 0) return 'ROAST';
    const terrain = terrainPool(gradient);
    if (terrain && mood !== 'waiting' && this.rotations % 2 === 1) return terrain;
    return MOOD_POOLS[mood];
  }
}
