import { FormState } from '../dashboard-form.utils';
import {
  WellnessEntry,
  WellnessEntryInput,
  WellnessSignal,
  WellnessTrend,
} from '../../../../services/wellness.service';

/** A wellness reading older than this many days no longer speaks for today's readiness. */
export const WELLNESS_MAX_AGE_DAYS = 2;

export const WELLNESS_SIGNAL_KEYS: Record<WellnessSignal, string> = {
  GOOD: 'WELLNESS.SIGNAL_GOOD',
  CAUTION: 'WELLNESS.SIGNAL_CAUTION',
  LOW: 'WELLNESS.SIGNAL_LOW',
};

/** What the readiness card shows next to the load-based form. */
export interface WellnessReadiness {
  signal: WellnessSignal;
  labelKey: string;
  noteKey: string;
  hrvDeviationPct: number | null;
  restingHrDeviation: number | null;
}

function daysBetween(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T00:00:00Z`);
  const to = Date.parse(`${toKey}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

/**
 * Wellness signal for the readiness card, combined with the load-based form state.
 * Null when there is no recent reading with a baseline to compare against.
 */
export function wellnessReadiness(
  trend: WellnessTrend | null | undefined,
  form: FormState | null,
  todayKey: string,
): WellnessReadiness | null {
  if (!trend?.signal || !trend.latest) return null;
  if (daysBetween(trend.latest.date, todayKey) > WELLNESS_MAX_AGE_DAYS) return null;
  return {
    signal: trend.signal,
    labelKey: WELLNESS_SIGNAL_KEYS[trend.signal],
    noteKey: readinessNoteKey(trend.signal, form),
    hrvDeviationPct: trend.hrvDeviationPct,
    restingHrDeviation: trend.restingHrDeviation,
  };
}

/** Advice when the body (wellness) and the training load (form) agree or disagree. */
export function readinessNoteKey(signal: WellnessSignal, form: FormState | null): string {
  const loadSaysRested = form === 'fresh' || form === 'neutral';
  if (signal === 'LOW') {
    return loadSaysRested ? 'WELLNESS.NOTE_LOW_DESPITE_FORM' : 'WELLNESS.NOTE_LOW';
  }
  if (signal === 'CAUTION') return 'WELLNESS.NOTE_CAUTION';
  return form === 'stressed' ? 'WELLNESS.NOTE_GOOD_UNDER_LOAD' : 'WELLNESS.NOTE_GOOD';
}

/** Polyline points (SVG user units) of one numeric field over the trend's entries. */
export function sparklinePoints(
  entries: WellnessEntry[],
  field: 'hrvRmssd' | 'restingHr' | 'sleepHours',
  width: number,
  height: number,
): string {
  const values = entries
    .map((e) => ({ date: e.date, v: e[field] }))
    .filter((p): p is { date: string; v: number } => typeof p.v === 'number');
  if (values.length < 2) return '';
  const min = Math.min(...values.map((p) => p.v));
  const max = Math.max(...values.map((p) => p.v));
  const span = max - min || 1;
  const first = values[0].date;
  const days = Math.max(daysBetween(first, values[values.length - 1].date), 1);
  return values
    .map((p) => {
      const x = (daysBetween(first, p.date) / days) * width;
      const y = height - ((p.v - min) / span) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Form values for a day: the saved entry when there is one, else blanks. */
export function entryToInput(entry: WellnessEntry | null | undefined): WellnessEntryInput {
  return {
    hrvRmssd: entry?.hrvRmssd ?? null,
    restingHr: entry?.restingHr ?? null,
    sleepHours: entry?.sleepHours ?? null,
    sleepQuality: entry?.sleepQuality ?? null,
    fatigue: entry?.fatigue ?? null,
    soreness: entry?.soreness ?? null,
    stress: entry?.stress ?? null,
    mood: entry?.mood ?? null,
    notes: entry?.notes ?? null,
  };
}
