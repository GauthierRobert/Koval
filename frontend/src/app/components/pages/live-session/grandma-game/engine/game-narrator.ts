import { GrandmaMood } from './grandma-race';
import {
  eventKey,
  eventPool,
  MOOD_POOLS,
  QuoteBag,
  QuoteMemory,
  QuotePool,
  ROAST_MOODS,
  terrainPool,
} from './grandma-quotes';
import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
import { ActiveEvent, EventKind } from './race-events';

/** Decides what grandma says and which toast is shown, from what happens on the ride. */

export interface NarratorToast {
  id: number;
  icon: UiIconName;
  titleKey: string;
}

export const EVENT_ICONS: Record<EventKind, UiIconName> = {
  cows: 'paw',
  sheep: 'paw',
  geese: 'bird',
  iceCream: 'ice-cream',
  selfie: 'camera',
  cat: 'cat',
  puncture: 'tool',
  seagull: 'bird',
  tractor: 'wind',
  tailwind: 'wind',
  headwind: 'wind',
  rain: 'umbrella',
  balloon: 'balloon',
  marmots: 'paw',
  spectators: 'users',
};

/** A line stays on screen this long, then she keeps quiet for `QUOTE_GAP_S`. */
const QUOTE_SHOW_S = 5;
const QUOTE_GAP_S = 15;
const TOAST_S = 4.5;
/** Every n-th rotation she quotes a cult movie, a French cult comedy or another reference. */
const CULT_EVERY = 3;
/** Cult slots take turns, in proportion to the pool sizes. */
const CULT_POOLS: readonly QuotePool[] = ['MOVIE', 'REFERENCE', 'MOVIE', 'COMEDY'];
/** Quiet time between two "that cookie was yours" remarks. */
const SNATCH_QUIET_S = 30;

export class GameNarrator {
  /** The line in the speech bubble; empty while she keeps quiet. */
  quoteKey = 'GRANDMA_GAME.QUOTE_WELCOME_1';
  toast: NarratorToast | null = null;
  private readonly bag: QuoteBag;
  /** The bubble is cleared at this time... */
  private quoteUntil = 0;
  /** ...and her next line comes at this one. */
  private nextQuoteAt = 0;
  private overrideUntil = 0;
  private toastUntil = 0;
  private lastMood: GrandmaMood = 'together';
  private rotations = 0;
  private nextToastId = 1;
  private snatchQuietUntil = 0;

  constructor(random: () => number = Math.random, memory?: QuoteMemory) {
    this.bag = new QuoteBag(random, memory);
  }

  /**
   * Call every frame with the current ride time, grandma's mood and the road gradient.
   * She says a line for 5 s, then keeps quiet for 15 s; a mood change gets an answer at once.
   */
  update(now: number, mood: GrandmaMood, gradient = 0): void {
    if (this.toast && now >= this.toastUntil) this.toast = null;
    if (now < this.overrideUntil) return;
    if (this.quoteKey && now >= this.quoteUntil) this.quoteKey = '';
    const moodChanged = mood !== this.lastMood;
    if (!moodChanged && now < this.nextQuoteAt) return;
    this.lastMood = mood;
    this.quoteKey = this.bag.draw(moodChanged ? MOOD_POOLS[mood] : this.nextPool(mood, gradient));
    this.quoteUntil = now + QUOTE_SHOW_S;
    this.nextQuoteAt = this.quoteUntil + QUOTE_GAP_S;
  }

  eventStarted(event: ActiveEvent, now: number): void {
    this.sayFrom(eventPool(event.kind), now, Math.min(8, event.endsAt - event.startedAt));
    this.show(EVENT_ICONS[event.kind], `GRANDMA_GAME.EVENT_${eventKey(event.kind)}`, now);
  }

  regrouped(now: number): void {
    this.sayFrom('REGROUP', now, 5);
    this.show('users', 'GRANDMA_GAME.TOAST_REGROUPED', now);
  }

  lapDone(now: number, finishedPointToPoint: boolean): void {
    this.sayFrom(finishedPointToPoint ? 'FINISH_LINE' : 'LAP', now, 5);
    this.show(
      'flag',
      finishedPointToPoint ? 'GRANDMA_GAME.TOAST_FINISH_LINE' : 'GRANDMA_GAME.TOAST_LAP',
      now,
    );
  }

  newInterval(now: number): void {
    this.sayFrom('INTERVAL', now, 4);
    this.show('timer', 'GRANDMA_GAME.TOAST_NEW_INTERVAL', now);
  }

  attackStarted(now: number): void {
    this.sayFrom('ATTACK', now, 7);
    this.show('rocket', 'GRANDMA_GAME.TOAST_ATTACK', now);
  }

  attackCaught(now: number): void {
    this.sayFrom('ATTACK_CAUGHT', now, 6);
    this.show('medal', 'GRANDMA_GAME.TOAST_ATTACK_CAUGHT', now);
  }

  attackEscaped(now: number): void {
    this.sayFrom('ATTACK_ESCAPED', now, 6);
    this.show('wind', 'GRANDMA_GAME.TOAST_ATTACK_ESCAPED', now);
  }

  /** She eats one of your cookies: said at most every half minute, never over a toast. */
  cookieSnatched(now: number): void {
    if (now < this.snatchQuietUntil || now < this.overrideUntil) return;
    this.snatchQuietUntil = now + SNATCH_QUIET_S;
    this.sayFrom('COOKIE_SNATCHED', now, 5);
  }

  outfitUnlocked(icon: UiIconName, titleKey: string, now: number): void {
    this.sayFrom('OUTFIT', now, 6);
    this.show(icon, titleKey, now);
  }

  welcome(now: number): void {
    this.sayFrom('WELCOME', now, 6);
  }

  say(quoteKey: string, now: number, seconds: number): void {
    this.quoteKey = quoteKey;
    this.overrideUntil = now + seconds;
    this.quoteUntil = now + seconds;
    this.nextQuoteAt = this.quoteUntil + QUOTE_GAP_S;
  }

  /** A line from `pool`, held for `seconds` over the mood rotation. */
  sayFrom(pool: QuotePool, now: number, seconds: number): void {
    this.say(this.bag.draw(pool), now, seconds);
  }

  show(icon: UiIconName, titleKey: string, now: number): void {
    this.toast = { id: this.nextToastId++, icon, titleKey };
    this.toastUntil = now + TOAST_S;
  }

  /** Movie, comedy or other reference every few rotations; a roast when the rider lags; else the climb/descent, or her mood. */
  private nextPool(mood: GrandmaMood, gradient: number): QuotePool {
    this.rotations++;
    if (this.rotations % CULT_EVERY === 0)
      return CULT_POOLS[(this.rotations / CULT_EVERY) % CULT_POOLS.length];
    if (ROAST_MOODS.has(mood) && this.rotations % 2 === 0) return 'ROAST';
    const terrain = terrainPool(gradient);
    if (terrain && mood !== 'waiting' && this.rotations % 2 === 1) return terrain;
    return MOOD_POOLS[mood];
  }
}
