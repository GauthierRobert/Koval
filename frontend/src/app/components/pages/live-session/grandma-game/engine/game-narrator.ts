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
import { Moment, NOWHERE, Situation, situationsOf, suits } from './quote-situations';
import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
import { ActiveEvent, EventKind } from './race-events';

/** Decides what grandma says and which toast is shown, from what happens on the ride. */

/** What the toast at the foot of a famous climb says. */
export interface FamousClimbToast {
  name: string;
  length: string;
  gradient: string;
  steepest: string;
  /** A cobbled sector: the stars the race gives it. Its sign says those, not gradients. */
  stars?: number;
}

export interface NarratorToast {
  id: number;
  icon: UiIconName;
  titleKey: string;
  /** Values for the placeholders of the title, if it has any. */
  params?: Record<string, string | number>;
  /** A key translated first and given to the title as its `name` placeholder. */
  nameKey?: string;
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
  penguins: 'paw',
  fish: 'paw',
  elephants: 'paw',
  camels: 'paw',
  highlandCows: 'paw',
};

/** A line stays on screen this long at least, then she keeps quiet for `QUOTE_GAP_S`. */
const QUOTE_SHOW_S = 5;
const QUOTE_GAP_S = 15;
/** Reading time: two seconds to notice the bubble, then fifteen characters a second. */
const READ_LEAD_S = 2;
const READ_CHARS_PER_S = 15;
/** She answers a change of mood at most this often: a rider yo-yoing is not told so each time. */
const MOOD_GAP_S = 12;
const TOAST_S = 4.5;
/** A toast is not replaced before it has been up this long: the next one waits its turn. */
const TOAST_MIN_S = 2.5;
const TOAST_QUEUE = 3;
/** A line a toast interrupted comes back for at least this long. */
const QUOTE_BACK_S = 3;
/** Every n-th rotation she quotes a cult movie, a French cult comedy or another reference. */
const CULT_EVERY = 3;
/** Cult slots take turns, in proportion to the pool sizes. */
const CULT_POOLS: readonly QuotePool[] = ['MOVIE', 'REFERENCE', 'MOVIE', 'COMEDY'];
/** A line about the climb (or the descent) wants this much slope; one about the flat, less than `FLAT_UNDER`. */
const CLIMB_FROM = 0.03;
const FLAT_UNDER = 0.015;
/** Below this cadence (while pedalling) for `LOW_CADENCE_AFTER_S`, she asks for leg speed. */
const LOW_CADENCE_RPM = 60;
const LOW_CADENCE_AFTER_S = 25;
const LOW_CADENCE_QUIET_S = 360;

export class GameNarrator {
  /** The line in the speech bubble; empty while she keeps quiet. */
  quoteKey = 'GRANDMA_GAME.QUOTE_WELCOME_1';
  toast: NarratorToast | null = null;
  /**
   * On a small screen her bubble and the toasts share one strip of sky: when this answers
   * true, her line waits for the toast to go instead of being read through it.
   */
  oneAtATime: () => boolean = () => false;
  /** The words of a line in the rider's language, to give long ones the time to be read. */
  textOf: (key: string) => string = () => '';
  /** Her line waiting behind a toast (see `oneAtATime`). */
  private held = '';
  private readonly bag: QuoteBag;
  /** The bubble is cleared at this time... */
  private quoteUntil = 0;
  /** ...and her next line comes at this one. */
  private nextQuoteAt = 0;
  private overrideUntil = 0;
  private toastUntil = 0;
  private toastSince = 0;
  /** Toasts waiting for the one on screen to have had its time. */
  private readonly waiting: ((now: number) => void)[] = [];
  /** Until then a change of mood gets no answer (see `MOOD_GAP_S`). */
  private moodQuietUntil = 0;
  private lastMood: GrandmaMood = 'together';
  private rotations = 0;
  private taunts = 0;
  private nextToastId = 1;
  private lowCadenceSince: number | null = null;
  /** What is around her (see `update`); set it before the welcome, which comes first. */
  around: Partial<Moment> = {};
  private cadenceQuietUntil = 0;

  constructor(random: () => number = Math.random, memory?: QuoteMemory) {
    this.bag = new QuoteBag(random, memory);
  }

  /**
   * Call every frame with the current ride time, grandma's mood and the road gradient.
   * She says a line for 5 s or more, then keeps quiet for 15 s. A change of mood gets an
   * answer sooner: once the line on screen has been read, and not again within a few seconds
   * (a mood that has come back by then gets none). While she is up the road after an attack
   * (`chasing`), she taunts the rider instead of chatting as if they rode side by side.
   * `around`: what the country, the light and the weather are like, for the lines that speak
   * of them; it holds for what she says at any other moment too (an event, the welcome).
   */
  update(
    now: number,
    mood: GrandmaMood,
    gradient = 0,
    chasing = false,
    around: Partial<Moment> = this.around,
  ): void {
    this.around = around;
    if (this.toast && now >= this.toastUntil) {
      this.toast = null;
      if (this.held) this.quoteKey = this.held;
      this.held = '';
    }
    if (this.waiting.length && now >= this.toastSince + TOAST_MIN_S) this.waiting.shift()!(now);
    if (now < this.overrideUntil) return;
    if (this.quoteKey && now >= this.quoteUntil) this.quoteKey = '';
    const moodChanged = mood !== this.lastMood;
    if (moodChanged ? now < Math.max(this.quoteUntil, this.moodQuietUntil) : now < this.nextQuoteAt)
      return;
    this.lastMood = mood;
    if (moodChanged) this.moodQuietUntil = now + MOOD_GAP_S;
    const key = this.line(this.poolFor(mood, gradient, moodChanged, chasing), {
      ...NOWHERE,
      ...around,
      climb: gradient > CLIMB_FROM,
      descent: gradient < -CLIMB_FROM,
      flat: Math.abs(gradient) < FLAT_UNDER,
      attack: chasing,
      ahead: chasing || mood === 'waiting' || mood === 'encouraging',
      beside: !chasing && mood === 'together',
    });
    const wait = this.speak(key, now);
    this.quoteUntil = now + wait + this.readingTime(key, QUOTE_SHOW_S);
    this.nextQuoteAt = this.quoteUntil + QUOTE_GAP_S;
  }

  /**
   * Her next line from `pool`, one that suits the moment. Up the road after an attack, every
   * other taunt is a film or comedy line about attacking, while there are some left to say.
   */
  private line(pool: QuotePool, moment: Moment): string {
    if (pool === 'ATTACK' && this.taunts++ % 2 === 1) {
      const cult = CULT_POOLS[(this.taunts >> 1) % CULT_POOLS.length];
      const key = this.bag.drawOnly(cult, (k) => situationsOf(k).includes('attack'));
      if (key) return key;
    }
    return this.bag.draw(pool, (k) => suits(k, moment));
  }

  /** Seconds a line needs on screen: `atLeast`, more for a long one. */
  private readingTime(key: string, atLeast: number): number {
    return Math.max(atLeast, READ_LEAD_S + this.textOf(key).length / READ_CHARS_PER_S);
  }

  /** Her new line: said now, or once the toast is gone; returns how long it waits. */
  private speak(key: string, now: number): number {
    const wait = this.toast && this.oneAtATime() ? Math.max(0, this.toastUntil - now) : 0;
    this.held = wait > 0 ? key : '';
    this.quoteKey = wait > 0 ? '' : key;
    return wait;
  }

  /**
   * Time passing while the ride is paused, when ride time stands still: what is on screen
   * goes away as it would have, and she says nothing new.
   */
  wait(elapsed: number): void {
    this.toastUntil -= elapsed;
    this.toastSince -= elapsed;
    this.quoteUntil -= elapsed;
    this.overrideUntil -= elapsed;
  }

  eventStarted(event: ActiveEvent, now: number): void {
    this.sayFrom(eventPool(event.kind), now, Math.min(8, event.endsAt - event.startedAt));
    this.show(EVENT_ICONS[event.kind], `GRANDMA_GAME.EVENT_${eventKey(event.kind)}`, now);
  }

  regrouped(now: number): void {
    this.sayFrom('REGROUP', now, 5);
    this.show('users', 'GRANDMA_GAME.TOAST_REGROUPED', now);
  }

  attackStarted(now: number): void {
    // No toast: the attack has its own banner, with the gap and the time left.
    this.sayFrom('ATTACK', now, 7);
  }

  attackCaught(now: number): void {
    this.sayFrom('ATTACK_CAUGHT', now, 6);
    this.show('medal', 'GRANDMA_GAME.TOAST_ATTACK_CAUGHT', now);
  }

  attackEscaped(now: number): void {
    this.sayFrom('ATTACK_ESCAPED', now, 6);
    this.show('wind', 'GRANDMA_GAME.TOAST_ATTACK_ESCAPED', now);
  }

  outfitUnlocked(icon: UiIconName, titleKey: string, now: number): void {
    this.sayFrom('OUTFIT', now, 6);
    this.show(icon, titleKey, now);
  }

  /** `famous`: the name and figures of a climb (or a pavé sector) of the Monuments, at its foot. */
  climbStarted(now: number, best: string | null, famous?: FamousClimbToast): void {
    if (famous) {
      this.sayFrom(famous.stars ? 'FAMOUS_PAVE' : 'FAMOUS_CLIMB', now, 7);
      const key = best
        ? 'TOAST_FAMOUS_CLIMB_BEST'
        : `TOAST_FAMOUS_${famous.stars ? 'SECTOR' : 'CLIMB'}`;
      this.show('mountain', 'GRANDMA_GAME.' + key, now, best ? { ...famous, best } : { ...famous });
    } else if (best) this.show('mountain', 'GRANDMA_GAME.TOAST_CLIMB_START_BEST', now, { best });
    else this.show('mountain', 'GRANDMA_GAME.TOAST_CLIMB_START', now);
  }

  /**
   * `time` and `delta` come formatted (m:ss); `delta` is null the first time up. `what`: a
   * climb, or a cobbled sector, which has no top to speak of.
   */
  climbFinished(
    now: number,
    record: boolean,
    time: string,
    delta: string | null,
    what: 'CLIMB' | 'SECTOR' = 'CLIMB',
  ): void {
    const key = (outcome: string) => `GRANDMA_GAME.TOAST_${what}_${outcome}`;
    if (record && delta) {
      this.sayFrom(`${what}_RECORD`, now, 6);
      this.show('trophy', key('RECORD'), now, { time, delta });
    } else if (delta) {
      this.show('timer', key('SLOWER'), now, { time, delta });
    } else {
      this.show('flag', key('FIRST'), now, { time });
    }
  }

  ghostPassed(now: number): void {
    this.sayFrom('GHOST', now, 6);
    this.show('bolt', 'GRANDMA_GAME.TOAST_GHOST_PASSED', now);
  }

  /** A career badge was just won: `nameKey` is the badge's name. */
  badgeWon(icon: UiIconName, nameKey: string, now: number): void {
    this.show(icon, 'GRANDMA_GAME.TOAST_BADGE', now, undefined, nameKey);
  }

  /**
   * Something to tell the rider (photo saved, challenge of the day…): a toast, grandma
   * stays as she is. `nameKey` fills the title's `name` placeholder once translated.
   */
  notice(
    icon: UiIconName,
    titleKey: string,
    now: number,
    nameKey?: string,
    params?: Record<string, string | number>,
  ): void {
    this.show(icon, titleKey, now, params, nameKey);
  }

  ghostLost(now: number): void {
    this.show('ghost', 'GRANDMA_GAME.TOAST_GHOST_LOST', now);
  }

  /**
   * Call with the rider's cadence (rpm, 0 = not pedalling or unknown): after a while spent
   * grinding she says so, at most every few minutes and never over another line.
   */
  cadence(now: number, rpm: number): void {
    if (rpm <= 0 || rpm >= LOW_CADENCE_RPM) {
      this.lowCadenceSince = null;
      return;
    }
    this.lowCadenceSince ??= now;
    if (
      now - this.lowCadenceSince < LOW_CADENCE_AFTER_S ||
      now < this.cadenceQuietUntil ||
      now < this.overrideUntil
    )
      return;
    this.cadenceQuietUntil = now + LOW_CADENCE_QUIET_S;
    this.lowCadenceSince = null;
    this.sayFrom('LOW_CADENCE', now, 5);
  }

  welcome(now: number): void {
    this.sayFrom('WELCOME', now, 6);
  }

  say(quoteKey: string, now: number, seconds: number): void {
    const wait = this.speak(quoteKey, now);
    this.overrideUntil = now + wait + this.readingTime(quoteKey, seconds);
    this.quoteUntil = this.overrideUntil;
    this.nextQuoteAt = this.quoteUntil + QUOTE_GAP_S;
  }

  /** A line from `pool`, held for `seconds` over the mood rotation. */
  sayFrom(pool: QuotePool, now: number, seconds: number): void {
    const here = { ...NOWHERE, ...this.around };
    const key = this.bag.draw(pool, (k) => suits(k, here));
    this.say(key, now, seconds);
  }

  /** A line of `pool` kept for `situation`, if one is still to be said (else nothing). */
  sayOf(situation: Situation, pool: QuotePool, now: number, seconds: number): void {
    const key = this.bag.drawOnly(pool, (k) => situationsOf(k).includes(situation));
    if (key) this.say(key, now, seconds);
  }

  show(
    icon: UiIconName,
    titleKey: string,
    now: number,
    params?: Record<string, string | number>,
    nameKey?: string,
  ): void {
    // The toast on screen has barely been seen: this one waits (the oldest give way).
    if (this.toast && now < this.toastSince + TOAST_MIN_S) {
      if (this.waiting.length >= TOAST_QUEUE) this.waiting.shift();
      this.waiting.push((later) => this.show(icon, titleKey, later, params, nameKey));
      return;
    }
    this.toastSince = now;
    // Her line could have come at `free`: with this toast it comes that much later.
    let free = this.toast ? Math.max(now, this.toastUntil) : now;
    this.toast = { id: this.nextToastId++, icon, titleKey, params, nameKey };
    this.toastUntil = now + TOAST_S;
    if (!this.oneAtATime()) return;
    if (this.quoteKey && now < this.quoteUntil) {
      // She was speaking: the line steps aside and comes back, long enough to be read.
      this.held = this.quoteKey;
      this.quoteKey = '';
      this.quoteUntil = Math.max(this.quoteUntil, now + QUOTE_BACK_S);
      free = now;
    }
    if (!this.held) return;
    const later = this.toastUntil - free;
    this.quoteUntil += later;
    this.nextQuoteAt = Math.max(this.nextQuoteAt, this.quoteUntil + QUOTE_GAP_S);
    if (this.overrideUntil > now) this.overrideUntil = this.quoteUntil;
  }

  private poolFor(
    mood: GrandmaMood,
    gradient: number,
    moodChanged: boolean,
    chasing: boolean,
  ): QuotePool {
    // Falling off the pace during a chase still gets her usual answer; holding it gets a taunt.
    if (chasing && (!moodChanged || mood === 'together')) return 'ATTACK';
    return moodChanged ? MOOD_POOLS[mood] : this.nextPool(mood, gradient);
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
