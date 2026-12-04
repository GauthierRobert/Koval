import { GRANDMA_QUOTES, GrandmaMood } from './grandma-race';
import { ActiveEvent, EventKind } from './race-events';

/** Decides what grandma says and which toast is shown, from what happens in the race. */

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

const QUOTE_ROTATE_S = 5;
const TOAST_S = 4.5;

const eventKey = (kind: EventKind) => kind.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

export class GameNarrator {
  quoteKey = GRANDMA_QUOTES.cruising[0];
  toast: NarratorToast | null = null;
  private quoteUntil = 0;
  private overrideUntil = 0;
  private toastUntil = 0;
  private lastMood: GrandmaMood = 'cruising';
  private index = 0;
  private nextToastId = 1;

  /** Call every frame with the current ride time. */
  update(now: number, mood: GrandmaMood): void {
    if (this.toast && now >= this.toastUntil) this.toast = null;
    if (now < this.overrideUntil) return;
    if (mood !== this.lastMood || now >= this.quoteUntil) {
      const quotes = GRANDMA_QUOTES[mood];
      this.index = mood !== this.lastMood ? 0 : (this.index + 1) % quotes.length;
      this.quoteKey = quotes[this.index];
      this.lastMood = mood;
      this.quoteUntil = now + QUOTE_ROTATE_S;
    }
  }

  eventStarted(event: ActiveEvent, now: number): void {
    const key = eventKey(event.kind);
    this.say(`GRANDMA_GAME.EVENT_QUOTE_${key}`, now, Math.min(8, event.endsAt - event.startedAt));
    this.show(EVENT_ICONS[event.kind], `GRANDMA_GAME.EVENT_${key}`, now);
  }

  overtaken(now: number): void {
    this.say('GRANDMA_GAME.QUOTE_OVERTAKE', now, 4);
    this.show('🛎️', 'GRANDMA_GAME.TOAST_OVERTAKEN', now);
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
}
