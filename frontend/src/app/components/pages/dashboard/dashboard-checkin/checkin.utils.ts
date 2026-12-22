import {
  WellnessEntry,
  WellnessEntryInput,
  WellnessSignal,
  WellnessTrend,
} from '../../../../services/wellness.service';

export type MeasureKey = 'sleepHours' | 'restingHr' | 'hrvRmssd';

export interface Measure {
  key: MeasureKey;
  labelKey: string;
  unit: string;
  /** Typed whole, on the plain number keyboard. */
  whole?: boolean;
  hintKey?: string;
  min: number;
  max: number;
  step: number;
}

export const SCALES = ['sleepQuality', 'fatigue', 'soreness', 'stress', 'mood'] as const;
export type ScaleKey = (typeof SCALES)[number];

export const SLEEP_HOURS: Measure = {
  key: 'sleepHours',
  labelKey: 'DASHBOARD.CHECKIN_SLEEP_HOURS',
  unit: 'h',
  hintKey: 'DASHBOARD.CHECKIN_SLEEP_HINT',
  min: 0,
  max: 24,
  step: 0.25,
};

/** Read from a watch or a strap: not everybody has them. */
export const DEVICE_MEASURES: Measure[] = [
  {
    key: 'restingHr',
    labelKey: 'DASHBOARD.CHECKIN_RESTING_HR',
    unit: 'bpm',
    whole: true,
    min: 25,
    max: 130,
    step: 1,
  },
  {
    key: 'hrvRmssd',
    labelKey: 'DASHBOARD.CHECKIN_HRV',
    unit: 'ms',
    min: 1,
    max: 300,
    step: 0.1,
  },
];

export const SIGNAL_KEYS: Record<WellnessSignal, string> = {
  GOOD: 'DASHBOARD.CHECKIN_SIGNAL_GOOD',
  CAUTION: 'DASHBOARD.CHECKIN_SIGNAL_CAUTION',
  LOW: 'DASHBOARD.CHECKIN_SIGNAL_LOW',
};

/** Today's entry, or null when the athlete has not checked in yet. */
export function todaysEntry(trend: WellnessTrend, todayKey: string): WellnessEntry | null {
  return trend.latest?.date === todayKey ? trend.latest : null;
}

export function inRange(measure: Measure, value: number | null | undefined): boolean {
  return value == null || (value >= measure.min && value <= measure.max);
}

const MEASURES = [SLEEP_HOURS, ...DEVICE_MEASURES];

/** The first number that cannot be right, in the order of the form. */
export function firstImplausible(input: WellnessEntryInput): MeasureKey | null {
  return MEASURES.find((m) => !inRange(m, input[m.key]))?.key ?? null;
}

/** False for a check-in without a single answer. */
export function hasAnswer(input: WellnessEntryInput): boolean {
  return [...SCALES, ...MEASURES.map((m) => m.key)].some((key) => input[key] != null);
}

/** The fields of an entry the API takes back: saving replaces the whole day. */
export function toInput(entry: WellnessEntry | null): WellnessEntryInput {
  if (!entry) return {};
  const { hrvRmssd, restingHr, sleepHours, sleepQuality, fatigue, soreness, stress, mood, notes } =
    entry;
  return { hrvRmssd, restingHr, sleepHours, sleepQuality, fatigue, soreness, stress, mood, notes };
}
