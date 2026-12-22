/**
 * How form (fitness − fatigue, also called TSB) reads in plain words. The one scale for the whole
 * app, so the dashboard, the Form page and the coach view never disagree about the same athlete.
 *
 * Colours: overreaching `--danger-*`, productive `--form-productive`, neutral `--text-muted`,
 * fresh `--success-*`, detraining `--text-dim`.
 */
export type FormZone = 'overreaching' | 'productive' | 'neutral' | 'fresh' | 'detraining';

/** Bands of the form scale, left to right. `min`/`max` bound the visible gauge. */
export const FORM_BANDS: readonly { zone: FormZone; min: number; max: number }[] = [
  { zone: 'overreaching', min: -45, max: -30 },
  { zone: 'productive', min: -30, max: -10 },
  { zone: 'neutral', min: -10, max: 5 },
  { zone: 'fresh', min: 5, max: 25 },
  { zone: 'detraining', min: 25, max: 40 },
];

const GAUGE_MIN = FORM_BANDS[0].min;
const GAUGE_MAX = FORM_BANDS[FORM_BANDS.length - 1].max;

export function formZone(tsb: number): FormZone {
  for (const band of FORM_BANDS.slice(0, -1)) if (tsb < band.max) return band.zone;
  return 'detraining';
}

/** Position of a form value on the gauge, in percent, kept inside the track. */
export function gaugePercent(tsb: number): number {
  const pct = ((tsb - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)) * 100;
  return Math.min(98, Math.max(2, pct));
}
