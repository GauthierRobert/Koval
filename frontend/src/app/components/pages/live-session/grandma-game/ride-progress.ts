import { signal } from '@angular/core';
import {
  Badge,
  BadgeId,
  BADGES,
  Career,
  CareerStore,
  CareerTracker,
  experience,
  Level,
  levelOf,
  localCareerStore,
} from './engine/career';
import { Challenge, CHALLENGE_REWARD, challengeOf, dayKey } from './engine/daily-challenge';
import {
  loadCookieTotal,
  newlyUnlocked,
  nextOutfit,
  Outfit,
  OutfitId,
  saveCookieTotal,
  unlockedOutfits,
} from './engine/cookie-jar';
import type { RideRecap } from './engine/game-session';
import { ROUTE_MAPS } from './maps/route-catalog';

/** The ride's recap plus what it earned for the career, for the end-of-ride summary. */
export interface RideOutcome extends RideRecap {
  /** Badges won on this ride. */
  badges: BadgeId[];
  level: Level;
  /** Levels gained on this ride. */
  levelsGained: number;
}

/**
 * What outlives a ride: the cookie jar (and grandma's outfits it pays for) and the career
 * (totals, level, badges). Keeps the game component free of the bookkeeping.
 */
export class RideProgress {
  /** Lifetime cookies (all rides). */
  readonly jarTotal = signal(loadCookieTotal());
  outfits: OutfitId[] = unlockedOutfits(this.jarTotal());
  private readonly career: Career;
  private tracker?: CareerTracker;
  private badges: BadgeId[] = [];
  private startLevel = 1;

  constructor(private readonly store: CareerStore = localCareerStore(loadCookieTotal())) {
    this.career = store.load();
  }

  /** Cookies still needed for grandma's next outfit (null when she has them all). */
  get cookiesToNextOutfit(): number | null {
    const total = this.jarTotal();
    const next = nextOutfit(total);
    return next ? next.cookies - total : null;
  }

  /** `ambiance`: the light this ride is ridden under. */
  startRide(ambiance: string): void {
    this.tracker = new CareerTracker(
      this.career,
      ambiance,
      ROUTE_MAPS.map((m) => m.id),
    );
    this.badges = [];
    this.startLevel = levelOf(experience(this.career)).level;
  }

  /** Today's challenge, to announce when the ride starts (null once it is done). */
  get openChallenge(): Challenge | null {
    const day = dayKey(new Date());
    const state = this.career.challenge;
    return state?.day === day && state.done ? null : challengeOf(day);
  }

  /** Adds cookies to the jar; returns the outfits they unlocked for grandma. */
  bank(count: number): Outfit[] {
    const before = this.jarTotal();
    const total = before + count;
    this.jarTotal.set(total);
    saveCookieTotal(total);
    const unlocked = newlyUnlocked(before, total);
    if (unlocked.length) this.outfits = unlockedOutfits(total);
    return unlocked;
  }

  /**
   * Feeds the career with the ride so far; `won` lists the badges it just earned, and
   * `challengeWon` is true when it just reached the challenge of the day (cookies banked).
   */
  record(recap: RideRecap): { outcome: RideOutcome; won: Badge[]; challengeWon: boolean } {
    const ids = this.tracker?.update(recap) ?? [];
    this.badges.push(...ids);
    const challengeWon = this.tracker?.takeChallengeWin() ?? false;
    if (challengeWon) {
      this.career.cookies += CHALLENGE_REWARD;
      this.bank(CHALLENGE_REWARD);
    }
    this.store.save(this.career);
    const level = levelOf(experience(this.career));
    return {
      outcome: {
        ...recap,
        badges: [...this.badges],
        level,
        levelsGained: level.level - this.startLevel,
      },
      won: BADGES.filter((b) => ids.includes(b.id)),
      challengeWon,
    };
  }
}

/** `firstRide` → `FIRST_RIDE`, for the badge's translation keys. */
export function badgeKey(id: string): string {
  return id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}
