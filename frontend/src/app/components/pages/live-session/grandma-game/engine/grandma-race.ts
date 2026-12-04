import { RiderBody, RoadConditions, stepSpeed } from './cycling-physics';
import { EventEffects, NO_EFFECTS } from './race-events';

/**
 * Race rules for "Grandma Overtakes You" — pure functions, no rendering, no Angular.
 *
 * Both riders move along the same route with real physics (gradient, wind, drafting).
 * Grandma rides near the workout's target power: hold your target and you slowly pull away,
 * fade and she rides past you ringing her bell, go way over target and her rockets fire.
 */

export type GrandmaMood = 'chasing' | 'cruising' | 'boosting' | 'beaten';
export type PowerZone = 'low' | 'close' | 'zone' | 'over';

/** What the race needs to know about the route. Implemented by RouteTrack. */
export interface RaceTrack {
  readonly length: number;
  readonly loop: boolean;
  gradientAt(distance: number): number;
  elevationAt(distance: number): number;
}

export interface RaceWorld {
  track: RaceTrack;
  rider: RiderBody;
  grandma: RiderBody;
  effects: EventEffects;
  /** Rolling-resistance multiplier of the surface at a distance (cobbles > 1). */
  surfaceAt: (distance: number) => number;
}

export interface RaceInputs {
  powerW: number;
  targetW: number;
  paused: boolean;
}

export interface RaceState {
  /** Distance ridden in the current lap, metres. */
  riderDist: number;
  /** Grandma's distance on the same lap reference (may be negative or exceed the lap). */
  grandmaDist: number;
  riderSpeed: number;
  grandmaSpeed: number;
  overtakes: number;
  inZoneSeconds: number;
  rideSeconds: number;
  totalDistance: number;
  climbed: number;
  lap: number;
  zone: PowerZone;
  mood: GrandmaMood;
  /** 0..1, how hard grandma's rockets are firing. */
  rocket: number;
  justOvertook: boolean;
  justFinishedLap: boolean;
  gameOver: boolean;
}

export const MAX_OVERTAKES = 3;
export const START_GAP = 30;
/** Grandma counts as having overtaken you once she is this far ahead. */
export const OVERTAKE_LEAD = 12;
/** She never lets you get further ahead than this (she tucks in behind a tractor). */
export const MAX_GAP = 80;
/** After an overtake she "takes a shortcut through the bakery" and reappears behind. */
const RESPAWN_GAP = 45;

const GRANDMA_FACTOR: Record<Exclude<PowerZone, 'over'>, number> = {
  low: 1.06,
  close: 1.0,
  zone: 0.93,
};
const ROCKET_FACTOR = 1.25;

export function powerZone(currentPower: number, targetPower: number): PowerZone {
  const ratio = targetPower > 0 ? currentPower / targetPower : 1;
  if (ratio < 0.85) return 'low';
  if (ratio < 0.95) return 'close';
  if (ratio <= 1.15) return 'zone';
  return 'over';
}

export function gapOf(state: RaceState): number {
  return state.riderDist - state.grandmaDist;
}

export function initialRaceState(): RaceState {
  return {
    riderDist: 0,
    grandmaDist: -START_GAP,
    riderSpeed: 0,
    grandmaSpeed: 0,
    overtakes: 0,
    inZoneSeconds: 0,
    rideSeconds: 0,
    totalDistance: 0,
    climbed: 0,
    lap: 1,
    zone: 'zone',
    mood: 'cruising',
    rocket: 0,
    justOvertook: false,
    justFinishedLap: false,
    gameOver: false,
  };
}

/** Start a new duel against grandma without moving the rider. */
export function rematch(state: RaceState): RaceState {
  return {
    ...state,
    grandmaDist: state.riderDist - START_GAP,
    grandmaSpeed: state.riderSpeed,
    overtakes: 0,
    gameOver: false,
    mood: 'cruising',
    justOvertook: false,
  };
}

export function stepRace(
  state: RaceState,
  dt: number,
  input: RaceInputs,
  world: RaceWorld,
): RaceState {
  const flags = { justOvertook: false, justFinishedLap: false };
  if (input.paused || dt <= 0) {
    return { ...state, ...flags, riderSpeed: 0, grandmaSpeed: 0, rocket: 0 };
  }

  const fx = world.effects ?? NO_EFFECTS;
  const zone = powerZone(input.powerW, input.targetW);
  const road = (distance: number): RoadConditions => ({
    gradient: world.track.gradientAt(distance),
    windMs: fx.windMs,
    dragFactor: fx.dragFactor,
    rollingFactor: fx.rollingFactor * world.surfaceAt(distance),
  });

  const riderSpeed = stepSpeed(
    state.riderSpeed,
    input.powerW,
    dt,
    world.rider,
    road(state.riderDist),
  );
  const rocket = zone === 'over' && !state.gameOver ? 1 : 0;
  const grandmaPower =
    (rocket
      ? Math.max(input.powerW * ROCKET_FACTOR, input.targetW)
      : input.targetW * GRANDMA_FACTOR[zone as 'low']) * fx.grandmaPowerFactor;
  const grandmaSpeed = state.gameOver
    ? riderSpeed
    : stepSpeed(state.grandmaSpeed, grandmaPower, dt, world.grandma, road(state.grandmaDist));

  const riderStep = riderSpeed * dt;
  const riderDist = state.riderDist + riderStep;
  let grandmaDist = state.grandmaDist + grandmaSpeed * dt;
  let overtakes = state.overtakes;

  if (riderDist - grandmaDist > MAX_GAP) grandmaDist = riderDist - MAX_GAP;
  if (!state.gameOver && grandmaDist - riderDist >= OVERTAKE_LEAD) {
    overtakes++;
    flags.justOvertook = true;
    grandmaDist = riderDist - RESPAWN_GAP;
  }

  const rise = world.track.elevationAt(riderDist) - world.track.elevationAt(state.riderDist);
  const gameOver = state.gameOver || overtakes >= MAX_OVERTAKES;
  const next: RaceState = {
    ...state,
    ...flags,
    riderDist,
    grandmaDist,
    riderSpeed,
    grandmaSpeed: gameOver ? riderSpeed : grandmaSpeed,
    overtakes,
    inZoneSeconds: state.inZoneSeconds + (zone === 'zone' ? dt : 0),
    rideSeconds: state.rideSeconds + dt,
    totalDistance: state.totalDistance + riderStep,
    climbed: state.climbed + (rise > 0 && rise < 5 ? rise : 0),
    zone,
    mood: moodFor(zone, gameOver),
    rocket,
    gameOver,
  };
  return wrapLap(next, world.track);
}

/** Crossing the line starts a new lap; both riders shift back so the gap is preserved. */
function wrapLap(state: RaceState, track: RaceTrack): RaceState {
  if (state.riderDist < track.length) return state;
  return {
    ...state,
    riderDist: state.riderDist - track.length,
    grandmaDist: state.grandmaDist - track.length,
    lap: state.lap + 1,
    justFinishedLap: true,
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
    'GRANDMA_GAME.QUOTE_CHASING_4',
  ],
  cruising: [
    'GRANDMA_GAME.QUOTE_CRUISING_1',
    'GRANDMA_GAME.QUOTE_CRUISING_2',
    'GRANDMA_GAME.QUOTE_CRUISING_3',
    'GRANDMA_GAME.QUOTE_CRUISING_4',
  ],
  boosting: [
    'GRANDMA_GAME.QUOTE_BOOSTING_1',
    'GRANDMA_GAME.QUOTE_BOOSTING_2',
    'GRANDMA_GAME.QUOTE_BOOSTING_3',
  ],
  beaten: ['GRANDMA_GAME.QUOTE_BEATEN_1'],
};
