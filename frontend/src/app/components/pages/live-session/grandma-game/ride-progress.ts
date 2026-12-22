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
import { Challenge, challengeOf, dayKey } from './engine/daily-challenge';
import { newlyUnlocked, Outfit, OutfitId, unlockedOutfits } from './engine/outfits';
import type { WonderId } from './engine/wonders';
import type { RideRecap } from './engine/game-session';
import type { CareerCheckpoint } from './engine/ride-checkpoint';
import { REGION_IDS } from './maps/world/world-regions';

/** The ride's recap plus what it earned for the career, for the end-of-ride summary. */
export interface RideOutcome extends RideRecap {
  /** Badges won on this ride. */
  badges: BadgeId[];
  level: Level;
  /** Levels gained on this ride. */
  levelsGained: number;
  /** Wonders met on this ride. */
  wonders: WonderId[];
}

/**
 * What outlives a ride: the career (totals, level, badges) and the outfits its kilometres
 * earn grandma. Keeps the game component free of the bookkeeping.
 */
export class RideProgress {
  outfits: OutfitId[];
  private readonly career: Career;
  private tracker?: CareerTracker;
  private badges: BadgeId[] = [];
  private wonders: WonderId[] = [];
  private startLevel = 1;

  constructor(private readonly store: CareerStore = localCareerStore()) {
    this.career = store.load();
    this.outfits = unlockedOutfits(this.career.km);
  }

  /**
   * `ambiance`: the light this ride is ridden under. `resume`: the ride comes back after a
   * reload, with what the career has counted of it already.
   */
  startRide(ambiance: string, resume?: CareerCheckpoint): void {
    this.tracker = new CareerTracker(this.career, ambiance, REGION_IDS);
    this.badges = [];
    this.wonders = [];
    this.startLevel = levelOf(experience(this.career)).level;
    if (!resume) {
      delete this.career.riding;
      return;
    }
    this.tracker.resume(resume);
    this.badges = BADGES.map((b) => b.id).filter((id) => resume.badges.includes(id));
    this.startLevel = Math.max(1, Math.min(this.startLevel, Math.floor(resume.startLevel)));
  }

  /** What the career has counted of the ride so far, kept with the ride's checkpoint. */
  checkpoint(): CareerCheckpoint {
    const counting = this.tracker?.counting ?? { last: null, counted: false };
    return { ...counting, badges: [...this.badges], startLevel: this.startLevel };
  }

  /** Notes a wonder met on the road; true the first time ever. */
  meet(wonder: WonderId): boolean {
    if (!this.wonders.includes(wonder)) this.wonders.push(wonder);
    if (this.career.wonders.includes(wonder)) return false;
    this.career.wonders.push(wonder);
    this.store.save(this.career);
    return true;
  }

  /** Today's challenge, to announce when the ride starts (null once it is done). */
  get openChallenge(): Challenge | null {
    const day = dayKey(new Date());
    const state = this.career.challenge;
    return state?.day === day && state.done ? null : challengeOf(day);
  }

  /**
   * Feeds the career with the ride so far; `won` lists the badges it just earned,
   * `challengeWon` is true when it just reached the challenge of the day and `unlocked`
   * lists the outfits its kilometres just earned grandma.
   */
  record(recap: RideRecap): {
    outcome: RideOutcome;
    won: Badge[];
    challengeWon: boolean;
    unlocked: Outfit[];
  } {
    const kmBefore = this.career.km;
    const ids = this.tracker?.update(recap) ?? [];
    this.badges.push(...ids);
    const challengeWon = this.tracker?.takeChallengeWin() ?? false;
    const unlocked = newlyUnlocked(kmBefore, this.career.km);
    if (unlocked.length) this.outfits = unlockedOutfits(this.career.km);
    this.store.save(this.career);
    const level = levelOf(experience(this.career));
    return {
      outcome: {
        ...recap,
        badges: [...this.badges],
        level,
        levelsGained: level.level - this.startLevel,
        wonders: [...this.wonders],
      },
      won: BADGES.filter((b) => ids.includes(b.id)),
      challengeWon,
      unlocked,
    };
  }
}

/** `firstRide` → `FIRST_RIDE`, for the badge's translation keys. */
export function badgeKey(id: string): string {
  return id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}
