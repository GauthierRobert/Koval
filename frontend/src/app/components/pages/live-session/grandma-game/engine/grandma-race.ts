import { RiderBody, RoadConditions, stepSpeed } from './cycling-physics';
import { EventEffects, NO_EFFECTS } from './race-events';

/**
 * Ride rules for "Ride with grandma": pure functions, no rendering, no Angular.
 *
 * You move along the route with real physics (gradient, wind, drafting, cobbles). Grandma is
 * your riding companion: she rides beside you while you hold the workout target, rolls a few
 * metres ahead and waits for you when you fade, and fires her rockets to stay with you when
 * you go way over target. She never drops behind you, except briefly during a mishap
 * (puncture, runaway cat), after which she catches up.
 */

export type GrandmaMood = 'together' | 'encouraging' | 'waiting' | 'boosting';
export type PowerZone = 'low' | 'close' | 'zone' | 'over';

/** What the race needs to know about the route. Implemented by RouteTrack. */
export interface RaceTrack {
  gradientAt(distance: number): number;
  elevationAt(distance: number): number;
}

export interface RaceWorld {
  track: RaceTrack;
  rider: RiderBody;
  effects: EventEffects;
  /** Rolling-resistance multiplier of the surface at a distance (cobbles > 1). */
  surfaceAt: (distance: number) => number;
  /** Lead an attack forces on grandma (null: she rides by the power-zone rules). */
  leadOverride?: number | null;
  /** Her rockets are lit by an attack, whatever your power. */
  attackRockets?: boolean;
  /** The zone to ride by, when it is read from more than this step's power (`SteadyZone`). */
  zone?: PowerZone;
}

export interface RaceInputs {
  powerW: number;
  targetW: number;
  paused: boolean;
}

export interface RaceState {
  /** Distance ridden on the route, metres. */
  riderDist: number;
  /** Grandma's distance on the same route. */
  grandmaDist: number;
  riderSpeed: number;
  grandmaSpeed: number;
  inZoneSeconds: number;
  /** Time spent riding side by side with grandma. */
  togetherSeconds: number;
  /** Time spent chasing her after an attack: she is away on purpose then. */
  chaseSeconds: number;
  rideSeconds: number;
  totalDistance: number;
  climbed: number;
  zone: PowerZone;
  mood: GrandmaMood;
  /** 0..1, how hard grandma's rockets are firing. */
  rocket: number;
  /** Grandma went well ahead to wait for you and has not been beside you since. */
  apart: boolean;
  /** Grandma was waiting ahead and you are side by side again. */
  justRegrouped: boolean;
}

/** Grandma counts as "beside you" within this many metres. */
export const SIDE_BY_SIDE = 3;
/** The furthest she rolls ahead while waiting for you. */
export const MAX_LEAD = 18;
/** A mishap (cows, puncture) can leave her just behind your wheel, never further. */
export const MAX_LAG = 3;
/** Lead she settles at, per power zone: never behind you. */
const LEAD_BY_ZONE: Record<PowerZone, number> = { zone: 0, over: 0, close: 6, low: 15 };
/** Above this lead she counts as "gone ahead": coming back beside you is a regroup. */
const REGROUP_FROM = 8;
/** 1/s: how quickly she drifts towards her wanted lead. */
const LEAD_RATE = 0.35;
/** Below this power nobody is pedalling: that time is not counted as riding with her. */
const PEDALLING_W = 20;
/** 1/s: how closely she follows the gap of an attack. */
const ATTACK_LEAD_RATE = 2.5;

/**
 * Shares of the target where the zones start. "On target" is 90 to 115 %: two power meters
 * seldom agree to better than 5 %, and a rider a hair under the target for an hour is doing
 * the workout, not being left behind.
 */
export const CLOSE_FROM = 0.8;
export const ZONE_FROM = 0.9;
export const ZONE_TO = 1.15;

export function powerZone(currentPower: number, targetPower: number): PowerZone {
  const ratio = targetPower > 0 ? currentPower / targetPower : 1;
  if (ratio < CLOSE_FROM) return 'low';
  if (ratio < ZONE_FROM) return 'close';
  if (ratio <= ZONE_TO) return 'zone';
  return 'over';
}

/** Metres grandma rides ahead of you (negative: she is behind after a mishap). */
export function leadOf(state: RaceState): number {
  return state.grandmaDist - state.riderDist;
}

/** Share of the ride spent beside her, percent: the time she attacks is hers, not counted. */
export function togetherPct(s: RaceState): number {
  const riding = s.rideSeconds - s.chaseSeconds;
  return riding > 0 ? Math.min(100, Math.round((s.togetherSeconds / riding) * 100)) : 0;
}

export function initialRaceState(): RaceState {
  return {
    riderDist: 0,
    grandmaDist: 0,
    riderSpeed: 0,
    grandmaSpeed: 0,
    inZoneSeconds: 0,
    togetherSeconds: 0,
    chaseSeconds: 0,
    rideSeconds: 0,
    totalDistance: 0,
    climbed: 0,
    zone: 'zone',
    mood: 'together',
    rocket: 0,
    apart: false,
    justRegrouped: false,
  };
}

/** The lead grandma wants right now: by zone, swayed by mishaps, with a little wobble. */
export function wantedLead(zone: PowerZone, effects: EventEffects, rideSeconds: number): number {
  const mishap = Math.max(-MAX_LAG, Math.min(4, (effects.grandmaPowerFactor - 1) * 10));
  const wobble = zone === 'zone' || zone === 'over' ? Math.sin(rideSeconds * 0.23) * 0.8 : 0;
  return Math.min(MAX_LEAD, LEAD_BY_ZONE[zone] + mishap + wobble);
}

export function stepRace(
  state: RaceState,
  dt: number,
  input: RaceInputs,
  world: RaceWorld,
): RaceState {
  const flags = { justRegrouped: false };
  if (input.paused) return { ...state, ...flags, riderSpeed: 0, grandmaSpeed: 0, rocket: 0 };
  // Two steps on the same clock tick: nothing moved, and nobody stopped either.
  if (dt <= 0) return { ...state, ...flags };

  const fx = world.effects ?? NO_EFFECTS;
  const zone = world.zone ?? powerZone(input.powerW, input.targetW);
  const road: RoadConditions = {
    gradient: world.track.gradientAt(state.riderDist),
    windMs: fx.windMs,
    dragFactor: fx.dragFactor,
    rollingFactor: fx.rollingFactor * world.surfaceAt(state.riderDist),
  };
  const riderSpeed = stepSpeed(state.riderSpeed, input.powerW, dt, world.rider, road);
  const riderStep = riderSpeed * dt;
  const riderDist = state.riderDist + riderStep;

  const lead = leadOf(state);
  const attacking = world.leadOverride !== undefined && world.leadOverride !== null;
  const wanted = attacking
    ? (world.leadOverride as number)
    : wantedLead(zone, fx, state.rideSeconds);
  // An attack moves her briskly; otherwise she drifts gently to her wanted lead.
  const rate = attacking ? ATTACK_LEAD_RATE : LEAD_RATE;
  const nextLead = lead + (wanted - lead) * (1 - Math.exp(-rate * dt));
  const grandmaDist = riderDist + nextLead;
  const grandmaSpeed = Math.max(0, (grandmaDist - state.grandmaDist) / dt);

  const together = Math.abs(nextLead) <= SIDE_BY_SIDE;
  flags.justRegrouped = together && state.apart;
  // Sitting on the saddle without pedalling is not riding with her, target or not.
  const pedalling = input.powerW >= PEDALLING_W;

  const rise = world.track.elevationAt(riderDist) - world.track.elevationAt(state.riderDist);
  const next: RaceState = {
    ...state,
    ...flags,
    riderDist,
    grandmaDist,
    riderSpeed,
    grandmaSpeed,
    inZoneSeconds: state.inZoneSeconds + (zone === 'zone' && pedalling ? dt : 0),
    togetherSeconds: state.togetherSeconds + (together && pedalling && !attacking ? dt : 0),
    chaseSeconds: state.chaseSeconds + (attacking ? dt : 0),
    rideSeconds: state.rideSeconds + dt,
    totalDistance: state.totalDistance + riderStep,
    climbed: state.climbed + (rise > 0 && rise < 5 ? rise : 0),
    apart: nextLead >= REGROUP_FROM || (state.apart && !together),
    zone,
    mood: world.attackRockets ? 'boosting' : moodFor(zone),
    rocket: zone === 'over' || world.attackRockets ? 1 : 0,
  };
  return next;
}

function moodFor(zone: PowerZone): GrandmaMood {
  if (zone === 'over') return 'boosting';
  if (zone === 'zone') return 'together';
  if (zone === 'close') return 'encouraging';
  return 'waiting';
}
