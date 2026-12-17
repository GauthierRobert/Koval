/**
 * The famous climbs of cycling's Monuments, as they are on the road: their length, their
 * gradient stretch by stretch, their cobbles, their hairpins and what stands at the top.
 * A road of the world that names one (`WorldRoad.climb`) ends with it, metre for metre, and
 * the place at its end is the summit.
 *
 * Figures are the ones the races publish (length, average and steepest gradient, altitude
 * of the top); the stretches in between follow the published profiles.
 */
import type { SpriteKind } from '../../sketch/sketch-sprites';

/** A stretch of a climb: its length in metres and its gradient in percent. */
export type ClimbStretch = readonly [metres: number, percent: number];

export interface MonumentClimb {
  /** Its own name, the same in every language. */
  name: string;
  /** The race that made it famous, in its own language. */
  race: string;
  /** From the foot to the top. */
  profile: readonly ClimbStretch[];
  /** Cobbled stretch, metres from the foot. */
  cobbles?: readonly [from: number, to: number];
  /** Hairpin bends on the way up (none: the road goes straight at the hill). */
  hairpins?: number;
  /** What stands at the top. */
  summit?: SpriteKind;
}

const FLANDERS = 'Ronde van Vlaanderen';
const LIEGE = 'Liège-Bastogne-Liège';
const SANREMO = 'Milano-Sanremo';
const LOMBARDIA = 'Il Lombardia';

export const MONUMENT_CLIMBS = {
  // 2.2 km at 4.2 %, steepest 11.6 %, top at 111 m: tarmac, then 1.5 km of cobbles.
  kwaremont: {
    name: 'Oude Kwaremont',
    race: FLANDERS,
    profile: [
      [600, 4],
      [300, 7.5],
      [200, 11.6],
      [300, 4],
      [800, 1.5],
    ],
    cobbles: [700, 2200],
  },
  // 360 m at 12.6 %, steepest 20.3 %, top at 80 m: cobbled from the first metre.
  paterberg: {
    name: 'Paterberg',
    race: FLANDERS,
    profile: [
      [80, 8],
      [100, 12],
      [60, 20.3],
      [60, 15],
      [60, 9.5],
    ],
    cobbles: [0, 360],
  },
  // 600 m at 11.6 %, steepest 22 %, top at 78 m: the steepest cobbles of Flanders.
  koppenberg: {
    name: 'Koppenberg',
    race: FLANDERS,
    profile: [
      [150, 6],
      [150, 13],
      [50, 19],
      [50, 22],
      [100, 13],
      [100, 7.5],
    ],
    cobbles: [0, 600],
  },
  // 1075 m, 92 m up, steepest 19.8 % under the chapel at 110 m.
  kapelmuur: {
    name: 'Muur van Geraardsbergen',
    race: FLANDERS,
    profile: [
      [300, 5],
      [275, 7.5],
      [200, 9.5],
      [150, 12],
      [50, 15],
      [50, 19.8],
      [50, 5],
    ],
    cobbles: [475, 1075],
    summit: 'church',
  },
  // 2 km at 8.9 %, steepest 20 %, top at 292 m.
  redoute: {
    name: 'Côte de La Redoute',
    race: LIEGE,
    profile: [
      [400, 5.4],
      [400, 8.5],
      [300, 10.5],
      [200, 12.5],
      [100, 20],
      [200, 11],
      [400, 6.1],
    ],
  },
  // 1.3 km at 11 %, steepest 16 %.
  roche: {
    name: 'Côte de la Roche-aux-Faucons',
    race: LIEGE,
    profile: [
      [300, 9.5],
      [300, 11.5],
      [100, 16],
      [200, 13.5],
      [200, 10.5],
      [200, 8],
    ],
  },
  // 1 km at 12.5 %, steepest 21 %.
  stockeu: {
    name: 'Côte de Stockeu',
    race: LIEGE,
    profile: [
      [200, 9],
      [200, 12],
      [200, 15],
      [100, 21],
      [100, 14],
      [200, 9],
    ],
  },
  // 5.6 km at 4.1 %, steepest 9 %, top at 239 m above the sea.
  cipressa: {
    name: 'Cipressa',
    race: SANREMO,
    profile: [
      [600, 3.5],
      [900, 5.5],
      [400, 9],
      [1200, 4.5],
      [1500, 3.2],
      [1000, 2.4],
    ],
    hairpins: 5,
  },
  // 3.7 km at 3.7 %, steepest 8 % just under the top at 160 m, four hairpins.
  poggio: {
    name: 'Poggio di Sanremo',
    race: SANREMO,
    profile: [
      [1000, 3],
      [1000, 3.6],
      [900, 3.2],
      [500, 5],
      [200, 8],
      [100, 1.5],
    ],
    hairpins: 4,
  },
  // 8.6 km at 6.2 %, steepest 14 %, a breather in the middle, the chapel at 754 m.
  ghisallo: {
    name: 'Madonna del Ghisallo',
    race: LOMBARDIA,
    profile: [
      [500, 5],
      [1000, 9.5],
      [300, 14],
      [1700, 9.2],
      [500, 6],
      [1500, 1],
      [1000, -1],
      [600, 6],
      [1000, 9.5],
      [500, 9.5],
    ],
    hairpins: 6,
    summit: 'church',
  },
  // 1.9 km at 15.7 %, steepest 25 %, top at 1124 m: the wall.
  sormano: {
    name: 'Muro di Sormano',
    race: LOMBARDIA,
    profile: [
      [200, 12],
      [300, 15],
      [300, 17],
      [200, 20],
      [100, 25],
      [300, 17],
      [300, 14],
      [200, 10],
    ],
    hairpins: 4,
  },
} as const satisfies Record<string, MonumentClimb>;

export type MonumentClimbId = keyof typeof MONUMENT_CLIMBS;

export const MONUMENT_CLIMB_IDS = Object.keys(MONUMENT_CLIMBS) as MonumentClimbId[];

export function monumentClimb(id: MonumentClimbId): MonumentClimb {
  return MONUMENT_CLIMBS[id];
}

export interface ClimbFigures {
  /** Metres of road and metres climbed, foot to top. */
  length: number;
  gain: number;
  /** Average and steepest gradient, as fractions. */
  gradient: number;
  steepest: number;
}

export function climbFigures(climb: MonumentClimb): ClimbFigures {
  let length = 0;
  let gain = 0;
  let steepest = 0;
  for (const [metres, percent] of climb.profile) {
    length += metres;
    gain += (metres * percent) / 100;
    steepest = Math.max(steepest, percent / 100);
  }
  return { length, gain, gradient: gain / length, steepest };
}

/**
 * A climb's figures as they are written on signs and in toasts: `360 m`, `12.6`, `20`.
 * `decimal` writes a number the reader's way (a comma in French).
 */
export function climbText(
  climb: MonumentClimb,
  decimal: (n: number) => string = String,
): { length: string; gradient: string; steepest: string } {
  const f = climbFigures(climb);
  const tenths = (n: number) => decimal(Math.round(n * 10) / 10);
  return {
    length: f.length < 1000 ? `${f.length} m` : `${tenths(f.length / 1000)} km`,
    gradient: tenths(f.gradient * 100),
    steepest: Math.round(f.steepest * 100).toString(),
  };
}
