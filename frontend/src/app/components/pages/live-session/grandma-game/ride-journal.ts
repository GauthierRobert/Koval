import type { GameSession } from './engine/game-session';
import type { OutfitId } from './engine/outfits';
import { every } from './ride-loop';
import type { RideNarration } from './ride-narration';
import { RideOutcome, RideProgress } from './ride-progress';

/** The ride's recap is handed on this often (and when the ride ends). */
const RECAP_INTERVAL_S = 5;
/** The ghost is saved every n-th recap (once a minute): a closed tab never says goodbye. */
const GHOST_SAVE_EVERY = 12;

/**
 * Keeps the books during a ride: every few seconds the ride so far is added to the career,
 * what it just won is announced, and the recap is handed on for the end-of-ride summary.
 */
export class RideJournal {
  readonly progress = new RideProgress();
  private recaps = 0;
  private readonly due = every(RECAP_INTERVAL_S);

  /** `publish`: the recap, and grandma's outfits when the ride just earned her a new one. */
  constructor(
    private readonly narration: RideNarration,
    private readonly publish: (outcome: RideOutcome, outfits: OutfitId[] | null) => void,
  ) {}

  /** Call on every ride step with the time it took. */
  tick(elapsed: number, session: GameSession): void {
    if (!this.due(elapsed)) return;
    if (++this.recaps % GHOST_SAVE_EVERY === 0) session.finish();
    this.record(session);
  }

  /** Adds the ride so far to the career, announces new badges and hands the recap on. */
  record(session: GameSession): void {
    const { outcome, won, challengeWon, unlocked } = this.progress.record(session.recap());
    this.narration.announce(won, challengeWon, unlocked, session.race.rideSeconds);
    this.publish(outcome, unlocked.length ? this.progress.outfits : null);
  }
}
