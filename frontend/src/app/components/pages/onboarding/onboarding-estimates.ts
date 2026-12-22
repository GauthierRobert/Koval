/**
 * Field estimates offered to athletes who do not know a threshold yet. Every function returns
 * `null` when its inputs cannot give a sensible value, so the UI never fills in nonsense.
 */

/** Race distances (km) a recent result can be entered for. */
export const RACE_DISTANCES_KM = { '5K': 5, '10K': 10, HALF: 21.0975 } as const;
export type RaceDistance = keyof typeof RACE_DISTANCES_KM;

/** FTP from the average power of a 20 min all-out test (95 %). */
export function ftpFromTwentyMinutes(avgPower: number | null): number | null {
  if (!avgPower || avgPower < 50 || avgPower > 700) return null;
  return Math.round(avgPower * 0.95);
}

/**
 * Threshold run pace (s/km) from a recent race: Riegel's model (exponent 1.06) gives the
 * distance the athlete would cover in one hour, which is the pace held at threshold.
 */
export function thresholdPaceFromRace(
  distanceKm: number,
  timeSeconds: number | null,
): number | null {
  if (!timeSeconds || timeSeconds <= 0 || distanceKm <= 0) return null;
  const pace = timeSeconds / distanceKm;
  if (pace < 120 || pace > 900) return null;
  const hourDistance = distanceKm * Math.pow(3600 / timeSeconds, 1 / 1.06);
  return Math.round(3600 / hourDistance);
}

/** CSS (s/100m) from a 400 m and a 200 m time trial: the pace of the 200 m in between. */
export function cssFromTimeTrials(t400: number | null, t200: number | null): number | null {
  if (!t400 || !t200 || t400 <= t200) return null;
  const css = (t400 - t200) / 2;
  if (css < 50 || css > 300) return null;
  return Math.round(css);
}

/**
 * Parses a duration typed as "m:ss" or "h:mm:ss" (also with ".", "," or "'" as separator: phone
 * number pads have no colon, and a French one only a comma). Returns
 * seconds, or `null` when the text is empty or not a duration.
 */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(/[:.,']/);
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d{1,2}$/.test(p))) return null;
  const nums = parts.map(Number);
  const [h, m, s] = nums.length === 3 ? nums : [0, ...nums];
  if (s > 59 || (nums.length === 3 && m > 59)) return null;
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : null;
}
