/**
 * The lines of grandma's that only make sense in a given moment: a film quote about the
 * climb, the rain, the cobbles, her attack, and what she sees around her (the sea, the
 * tulips of the polder, a village bench, the Alps). Each is said only when that moment is
 * there; all her other lines suit any time. The table is by pool and line number, as in
 * `GRANDMA_GAME.QUOTE_<POOL>_<n>`; `quote-situations.spec.ts` checks that every line exists
 * and that the lines naming a country, in either language, are tied to it.
 *
 * What gets a place: a line that speaks of something as being there (seen, heard, met while
 * she waits) or of the weather of the moment. Her memories, her home (the cat, the garden,
 * the bakery she always promises) and figures of speech go everywhere.
 *
 * Lines of the pools she only uses when she is ahead (WAITING, ENCOURAGING, ROAST) need no
 * entry for it.
 */
import type { RegionId } from '../maps/world/world-types';
import type { QuotePool } from './grandma-quotes';

/** Kinds of country a line can speak of (see `PLACES`). */
export type Place =
  | 'sky'
  | 'green'
  | 'village'
  | 'farm'
  | 'cows'
  | 'ducks'
  | 'sea'
  | 'mountains'
  | 'alps'
  | 'castle'
  | 'windmill'
  | 'polder'
  | 'north'
  | 'sand';

const regions = (ids: string) => ids.split(' ') as RegionId[];

/**
 * The regions where each kind of country is found (`quote-situations.spec.ts` checks the
 * names). A region added to the world later hears none of these lines until it is listed.
 */
export const PLACES: Readonly<Record<Place, readonly RegionId[]>> = {
  /** Open air: wind, clouds, rain, birds overhead. Not under the sea, not on the Moon. */
  sky: regions(
    'polder fjord toscana ardennes riviera alpine mesa jungle glacier icefield clouds ' +
      'flanders nord lario highlands sakura savanna dunes volcano',
  ),
  /** Green country as at home: its small birds and animals, its flowers, leaves and hikers. */
  green: regions(
    'polder fjord toscana ardennes riviera alpine flanders nord lario highlands sakura',
  ),
  /** Villages like hers: a bakery, a café, a bench, a postman, a bus stop, a town hall. */
  village: regions(
    'polder fjord toscana ardennes riviera alpine mesa flanders nord lario highlands',
  ),
  /** Farmland: fields, hay, farmers and their tractors, sheepdogs. */
  farm: regions('polder toscana ardennes flanders nord'),
  cows: regions('polder ardennes alpine flanders nord highlands'),
  /** A canal, a lake or a pond with its ducks, swans and geese. */
  ducks: regions('polder toscana flanders nord lario highlands sakura'),
  /** The sea in sight: gulls, fishermen, sea air. */
  sea: regions('fjord riviera icefield'),
  mountains: regions('fjord alpine lario highlands sakura glacier'),
  alps: regions('alpine lario'),
  castle: regions('toscana ardennes riviera lario highlands'),
  windmill: regions('polder flanders'),
  polder: regions('polder'),
  /** The north of France and Flanders, as the films and the races speak of it. */
  north: regions('flanders nord'),
  sand: regions('dunes'),
};

export type Situation =
  | 'climb'
  | 'descent'
  | 'flat'
  | 'attack'
  | 'ahead'
  | 'beside'
  /** The last stretch of the workout: the flamme rouge, the line in sight. */
  | 'finish'
  | 'rain'
  | 'wind'
  | 'sun'
  /** The light the ride is ridden under. */
  | 'morning'
  | 'evening'
  | 'cobbles'
  | Place;

/** What is true of the ride right now. */
export type Moment = Readonly<Record<Situation, boolean>>;

export const SITUATION_LINES: Readonly<
  Record<Situation, Partial<Record<QuotePool, readonly number[]>>>
> = {
  climb: {
    COMEDY: [
      8, 12, 13, 28, 31, 34, 43, 45, 53, 59, 60, 65, 67, 88, 89, 103, 117, 121, 129, 132, 133, 139,
      145,
    ],
    ENCOURAGING: [65],
    MOVIE: [
      31, 37, 39, 56, 62, 69, 73, 86, 91, 99, 106, 109, 134, 135, 147, 162, 176, 182, 183, 185, 191,
      193, 203, 215, 227, 228, 254, 269, 271, 292, 298, 299, 308, 319,
    ],
    REFERENCE: [9, 15, 30, 47, 50, 61, 104, 105, 108, 123],
    ROAST: [140],
  },
  descent: {
    MOVIE: [52, 287, 325],
  },
  flat: {
    TOGETHER: [70, 109, 191],
  },
  attack: {
    COMEDY: [47, 53, 118, 127],
    MOVIE: [112, 113, 144, 166, 217, 232, 245, 258, 259, 262, 275, 281, 294, 300, 304],
    REFERENCE: [20, 40, 44, 62, 66],
  },
  ahead: {
    COMEDY: [90, 115],
    MOVIE: [100, 171, 315, 326],
    REFERENCE: [63, 94, 121, 136, 138],
  },
  beside: {
    MOVIE: [143],
    REFERENCE: [126],
  },
  finish: {
    REFERENCE: [64, 122, 142],
  },
  rain: {
    MOVIE: [92, 250],
    REFERENCE: [118],
  },
  wind: {
    COMEDY: [73],
    ENCOURAGING: [121],
    MOVIE: [44, 148, 225, 237],
    REFERENCE: [130],
    TOGETHER: [37, 181, 200],
    WAITING: [145],
  },
  sun: {
    REFERENCE: [17],
    TOGETHER: [109, 137, 151, 177, 193],
  },
  morning: {
    MOVIE: [25, 83, 101],
    REFERENCE: [12],
  },
  evening: {
    WAITING: [143],
  },
  cobbles: {
    CLIMB: [36],
    MOVIE: [76, 122, 264],
    REFERENCE: [65, 134],
    TOGETHER: [69, 120],
    WAITING: [52],
  },
  sky: {
    ATTACK: [17],
    CLIMB: [40, 66, 139],
    COMEDY: [69, 88, 92, 105, 148],
    DESCENT: [8, 20, 35, 50, 56, 65, 70],
    EVENT_BALLOON: [8],
    MOVIE: [88, 129, 186, 226, 252, 286, 297],
    REFERENCE: [21],
    ROAST: [30, 85],
    TOGETHER: [97, 171],
    WAITING: [110, 127, 132, 143],
    WELCOME: [7],
  },
  green: {
    CLIMB: [77, 132, 135],
    DESCENT: [77, 90],
    ENCOURAGING: [129],
    EVENT_CAT: [2, 8],
    MOVIE: [114],
    ROAST: [70],
    TOGETHER: [188],
    WAITING: [2, 7, 92, 101, 108],
  },
  village: {
    BOOSTING: [52],
    CLIMB: [72],
    DESCENT: [51, 99],
    EVENT_BALLOON: [9],
    MOVIE: [218],
    TOGETHER: [93, 105],
    WAITING: [6, 15, 17, 51, 56, 68, 72, 74, 88, 91, 96, 97, 114, 137, 139, 148],
  },
  farm: {
    EVENT_TRACTOR: [4],
    TOGETHER: [62],
    WAITING: [27, 41, 106, 121],
  },
  cows: {
    BOOSTING: [17, 101],
    CLIMB: [57],
    DESCENT: [23, 89],
    EVENT_HEADWIND: [6],
    TOGETHER: [101],
    WAITING: [46],
  },
  ducks: {
    WAITING: [40, 47, 62, 76, 83],
  },
  sea: {
    TOGETHER: [65, 115],
    WAITING: [67, 75],
  },
  mountains: {
    CLIMB: [124],
  },
  alps: {
    CLIMB: [23],
    TOGETHER: [78],
  },
  castle: {
    REFERENCE: [135],
  },
  windmill: {
    TOGETHER: [54],
    WAITING: [64],
  },
  polder: {
    TOGETHER: [70, 74, 95],
  },
  north: {
    MOVIE: [44],
  },
  sand: {
    TOGETHER: [84],
  },
};

/** No situation at all: only the lines that suit any time. */
export const NOWHERE = Object.fromEntries(
  Object.keys(SITUATION_LINES).map((s) => [s, false]),
) as Moment;

/** Which kinds of country `region` is. */
export function placesOf(region: RegionId): Record<Place, boolean> {
  const here = (regions: readonly RegionId[]) => regions.includes(region);
  return Object.fromEntries(
    (Object.keys(PLACES) as Place[]).map((place) => [place, here(PLACES[place])]),
  ) as Record<Place, boolean>;
}

const BY_LINE = new Map<string, Situation[]>();
for (const situation of Object.keys(SITUATION_LINES) as Situation[])
  for (const [pool, lines] of Object.entries(SITUATION_LINES[situation]))
    for (const n of lines) {
      const key = `GRANDMA_GAME.QUOTE_${pool}_${n}`;
      BY_LINE.set(key, [...(BY_LINE.get(key) ?? []), situation]);
    }

/** The moments a line needs (none: it suits any time). */
export function situationsOf(quoteKey: string): readonly Situation[] {
  return BY_LINE.get(quoteKey) ?? [];
}

/** Whether a line can be said now. */
export function suits(quoteKey: string, moment: Moment): boolean {
  return situationsOf(quoteKey).every((s) => moment[s]);
}
