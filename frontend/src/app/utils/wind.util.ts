/** 8-point compass labels, clockwise from north; translated with `COMMON.COMPASS_<point>`. */
export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type CompassPoint = (typeof COMPASS_POINTS)[number];

/** Normalises any angle to [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Nearest 8-point compass label for a direction in degrees (0 = north, 90 = east). */
export function compassPoint(deg: number): CompassPoint {
  return COMPASS_POINTS[Math.round(normalizeDeg(deg) / 45) % 8];
}

/** Parses a wind direction typed in a form (0–360), or `undefined` when empty or invalid. */
export function parseWindDirection(value: number | string | null | undefined): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 360) return undefined;
  return Math.round(n) % 360;
}

export type WindEffect = 'head' | 'tail' | 'cross';

/** Below this head/tail component (km/h) a section counts as crosswind / neutral. */
const NEUTRAL_WIND_KMH = 1;

/** Classifies a signed head (+) / tail (-) wind component. */
export function windEffect(headwindKmh: number): WindEffect {
  if (headwindKmh >= NEUTRAL_WIND_KMH) return 'head';
  if (headwindKmh <= -NEUTRAL_WIND_KMH) return 'tail';
  return 'cross';
}
