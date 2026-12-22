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
  min: number;
  max: number;
  step: number;
}

export const SCALES = ['sleepQuality', 'fatigue', 'soreness', 'stress', 'mood'] as const;
export type ScaleKey = (typeof SCALES)[number];

export const SLEEP_HOURS: Measure = {
  key: 'sleepHours',
  labelKey: 'DASHBOARD.CHECKIN_SLEEP_HOURS',
  min: 0,
  max: 24,
  step: 0.25,
};

/** Read from a watch or a strap: not everybody has them. */
export const DEVICE_MEASURES: Measure[] = [
  { key: 'restingHr', labelKey: 'DASHBOARD.CHECKIN_RESTING_HR', min: 25, max: 130, step: 1 },
  { key: 'hrvRmssd', labelKey: 'DASHBOARD.CHECKIN_HRV', min: 1, max: 300, step: 1 },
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

/** True when there is something to save and every number is plausible. */
export function canSaveCheckin(input: WellnessEntryInput): boolean {
  const valid = [SLEEP_HOURS, ...DEVICE_MEASURES].every((m) => inRange(m, input[m.key]));
  const filled = [...SCALES, 'sleepHours', 'restingHr', 'hrvRmssd'] as const;
  return valid && filled.some((key) => input[key] != null);
}

/** The fields of an entry the API takes back: saving replaces the whole day. */
export function toInput(entry: WellnessEntry | null): WellnessEntryInput {
  if (!entry) return {};
  const { hrvRmssd, restingHr, sleepHours, sleepQuality, fatigue, soreness, stress, mood, notes } =
    entry;
  return { hrvRmssd, restingHr, sleepHours, sleepQuality, fatigue, soreness, stress, mood, notes };
}
