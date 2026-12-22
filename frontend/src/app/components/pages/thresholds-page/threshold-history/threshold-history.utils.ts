import { SportType } from '../../../../services/zone';
import {
  ThresholdHistoryItem,
  ThresholdType,
} from '../../../../services/threshold-history.service';
import { THRESHOLD_SPECS, ThresholdSpec } from '../../onboarding/onboarding.model';
import { formatPace } from '../../../shared/format/format.utils';

/** Thresholds shown per sport, heart-rate references for all. */
const TYPES_BY_SPORT: Record<SportType, ThresholdType[]> = {
  CYCLING: ['FTP', 'WEIGHT_KG', 'LTHR', 'MAX_HR', 'RESTING_HR'],
  RUNNING: ['THRESHOLD_PACE', 'LTHR', 'MAX_HR', 'RESTING_HR'],
  SWIMMING: ['CSS', 'LTHR', 'MAX_HR', 'RESTING_HR'],
};

const PACE_TYPES: ReadonlySet<ThresholdType> = new Set(['THRESHOLD_PACE', 'CSS']);

export interface HistoryChange {
  date: string;
  label: string;
  /** How the value got there, when it says something the athlete did not type here. */
  sourceKey: string | null;
}

/** An edit on this page (ATHLETE) needs no comment; the first value known (BASELINE) has no date. */
const SOURCE_KEYS: Partial<Record<ThresholdHistoryItem['source'], string>> = {
  ONBOARDING: 'THRESHOLDS.SOURCE_ONBOARDING',
  TEST: 'THRESHOLDS.SOURCE_TEST',
};

export interface ThresholdTrack {
  type: ThresholdType;
  current: string;
  /** SVG path of the step line in a 100 × 30 box; null with a single value. */
  path: string | null;
  /** Most recent changes first (at most 4). */
  changes: HistoryChange[];
}

/** "285 W", "4:05 /km", "1:38 /100 m", "168 bpm", "72 kg"; "—" when cleared. */
export function formatThreshold(type: ThresholdType, value: number | null): string {
  if (value == null) return '—';
  switch (type) {
    case 'FTP':
      return `${value} W`;
    case 'THRESHOLD_PACE':
      return `${formatPace(value)} /km`;
    case 'CSS':
      return `${formatPace(value)} /100 m`;
    case 'WEIGHT_KG':
      return `${value} kg`;
    default:
      return `${value} bpm`;
  }
}

/**
 * Step-line path through the values (x by date, y by value). Paces are inverted so that up
 * always means a better (higher power / faster) threshold. With `until`, the last value runs on
 * to that day, as it is still the current one.
 */
export function stepPath(
  type: ThresholdType,
  items: ThresholdHistoryItem[],
  until?: string,
): string | null {
  const points = items.filter((i) => i.value != null);
  if (points.length < 2) return null;
  const times = points.map((p) => Date.parse(p.effectiveFrom));
  const values = points.map((p) => (PACE_TYPES.has(type) ? -p.value! : p.value!));
  const end = until ? Date.parse(until) : 0;
  const [t0, t1] = [Math.min(...times), Math.max(...times, end)];
  const [v0, v1] = [Math.min(...values), Math.max(...values)];
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * 100);
  const y = (v: number) => (v1 === v0 ? 15 : 28 - ((v - v0) / (v1 - v0)) * 26);
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(x(times[0]))},${r(y(values[0]))}`;
  for (let i = 1; i < points.length; i++) {
    d += ` H${r(x(times[i]))} V${r(y(values[i]))}`;
  }
  return end ? `${d} H${r(x(end))}` : d;
}

/** One track per threshold of the sport that has history, in display order. */
export function buildTracks(
  items: ThresholdHistoryItem[],
  sport: SportType,
  today?: string,
): ThresholdTrack[] {
  return TYPES_BY_SPORT[sport]
    .map((type) => {
      const entries = items
        .filter((i) => i.type === type)
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      if (!entries.length) return null;
      return {
        type,
        current: formatThreshold(type, entries[entries.length - 1].value),
        path: stepPath(type, entries, today),
        changes: entries
          .slice(-4)
          .reverse()
          .map((e) => ({
            date: e.effectiveFrom,
            label: formatThreshold(type, e.value),
            sourceKey: SOURCE_KEYS[e.source] ?? null,
          })),
      };
    })
    .filter((t): t is ThresholdTrack => t !== null);
}

/** The thresholds asked at sign-up, with the typical values offered to someone who never tested. */
const SIGN_UP_THRESHOLDS: Partial<Record<ThresholdType, ThresholdSpec['key']>> = {
  FTP: 'ftp',
  THRESHOLD_PACE: 'functionalThresholdPace',
  CSS: 'criticalSwimSpeed',
};

/**
 * Translation key saying that `value` is still the typical one picked at sign-up, so not a measure
 * of this athlete. Null when it was typed, tested or changed since.
 */
export function signUpNote(
  items: ThresholdHistoryItem[],
  type: ThresholdType,
  value: number | null,
): string | null {
  const latest = items
    .filter((i) => i.type === type)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .at(-1);
  const key = SIGN_UP_THRESHOLDS[type];
  if (!key || latest?.source !== 'ONBOARDING' || latest.value !== value) return null;
  const presets = THRESHOLD_SPECS[key].presets;
  if (value === presets.BEGINNER) return 'THRESHOLDS.NOTE_BEGINNER';
  return Object.values(presets).includes(value!) ? 'THRESHOLDS.NOTE_TYPICAL' : null;
}
