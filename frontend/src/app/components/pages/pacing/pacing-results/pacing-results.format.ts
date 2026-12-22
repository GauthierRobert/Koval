import { formatFixed } from '../../../shared/format/format.utils';

/** Race clock: h:mm:ss. */
export function formatPacingClock(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Section split: "1h 05m" from an hour up, else "m:ss". */
export function formatPacingSplit(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function formatKm(meters: number): string {
  return formatFixed(meters / 1000, 1);
}

/** Total positive elevation change along a sequence of elevations (m). */
export function elevationGain(elevations: number[]): number {
  let gain = 0;
  for (let i = 1; i < elevations.length; i++) {
    const d = elevations[i] - elevations[i - 1];
    if (d > 0) gain += d;
  }
  return Math.round(gain);
}

export interface TranslatedText {
  key: string;
  params: Record<string, string>;
}

/**
 * The plan's fuel line in the user's language. The backend writes it in English
 * ("232g carbs over 173 min (~80g/hr)"); null when it says something else, to show it as sent.
 */
export function fuelText(nutritionPlan: string | undefined): TranslatedText | null {
  const m = /^(\d+)g carbs.*\(~(\d+)g\/hr\)$/.exec(nutritionPlan ?? '');
  return m && { key: 'PACING.RESULTS.KPI_CARBS', params: { grams: m[1], rate: m[2] } };
}

/** The target pace behind a run or swim plan, from "4:10 /km for 21km"; null when none is given. */
export function basisText(targetBasis: string | undefined | null): TranslatedText | null {
  const m = /^(\d+:\d\d \/)(km|100m)\b/.exec(targetBasis ?? '');
  if (!m) return null;
  const pace = m[1] + (m[2] === 'km' ? 'km' : '100 m');
  return { key: 'PACING.RESULTS.KPI_TARGET_PACE', params: { pace } };
}
