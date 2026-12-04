/**
 * Pure game rules for "Grandma Overtakes You" — no rendering, no Angular.
 *
 * `gap` is how far (metres) the rider is ahead of grandma. Positive = she is behind.
 * Below target she pedals past you; way above target she fires her rocket boosters
 * (she hates losing), so the only way to keep her behind is to ride in the zone.
 */

export type GrandmaMood = 'chasing' | 'cruising' | 'boosting' | 'beaten';
export type PowerZone = 'low' | 'close' | 'zone' | 'over';

export interface RaceState {
  gap: number;
  overtakes: number;
  inZoneSeconds: number;
  zone: PowerZone;
  mood: GrandmaMood;
  /** True during the frame grandma completes an overtake. */
  justOvertook: boolean;
  gameOver: boolean;
}

export const MAX_OVERTAKES = 3;
export const START_GAP = 12;
const MAX_GAP = 30;
/** Once grandma is this far ahead, the overtake counts and the race resets. */
const OVERTAKE_GAP = -10;

/** Metres per second grandma gains (positive) or loses (negative) per zone. */
const GRANDMA_GAIN: Record<PowerZone, number> = {
  low: 6,
  close: 2,
  zone: -3,
  over: 4,
};

export function powerZone(currentPower: number, targetPower: number): PowerZone {
  const ratio = targetPower > 0 ? currentPower / targetPower : 1;
  if (ratio < 0.85) return 'low';
  if (ratio < 0.95) return 'close';
  if (ratio <= 1.15) return 'zone';
  return 'over';
}

export function initialRaceState(): RaceState {
  return {
    gap: START_GAP,
    overtakes: 0,
    inZoneSeconds: 0,
    zone: 'zone',
    mood: 'cruising',
    justOvertook: false,
    gameOver: false,
  };
}

export function stepRace(
  state: RaceState,
  dt: number,
  currentPower: number,
  targetPower: number,
): RaceState {
  if (state.gameOver) return { ...state, justOvertook: false };

  const zone = powerZone(currentPower, targetPower);
  let gap = Math.min(MAX_GAP, state.gap - GRANDMA_GAIN[zone] * dt);
  let overtakes = state.overtakes;
  let justOvertook = false;

  if (gap <= OVERTAKE_GAP) {
    overtakes++;
    justOvertook = true;
    gap = START_GAP;
  }

  const gameOver = overtakes >= MAX_OVERTAKES;
  return {
    gap,
    overtakes,
    inZoneSeconds: state.inZoneSeconds + (zone === 'zone' ? dt : 0),
    zone,
    mood: moodFor(zone, gameOver),
    justOvertook,
    gameOver,
  };
}

function moodFor(zone: PowerZone, gameOver: boolean): GrandmaMood {
  if (gameOver) return 'beaten';
  if (zone === 'over') return 'boosting';
  if (zone === 'zone') return 'cruising';
  return 'chasing';
}

/** i18n keys for grandma's speech bubble, per mood. */
export const GRANDMA_QUOTES: Record<GrandmaMood, string[]> = {
  chasing: [
    'GRANDMA_GAME.QUOTE_CHASING_1',
    'GRANDMA_GAME.QUOTE_CHASING_2',
    'GRANDMA_GAME.QUOTE_CHASING_3',
  ],
  cruising: [
    'GRANDMA_GAME.QUOTE_CRUISING_1',
    'GRANDMA_GAME.QUOTE_CRUISING_2',
    'GRANDMA_GAME.QUOTE_CRUISING_3',
  ],
  boosting: [
    'GRANDMA_GAME.QUOTE_BOOSTING_1',
    'GRANDMA_GAME.QUOTE_BOOSTING_2',
    'GRANDMA_GAME.QUOTE_BOOSTING_3',
  ],
  beaten: ['GRANDMA_GAME.QUOTE_BEATEN_1'],
};
