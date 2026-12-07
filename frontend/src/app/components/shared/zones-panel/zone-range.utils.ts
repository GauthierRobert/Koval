import { User } from '../../../models/user.model';
import { SportType, Zone, ZoneSystem } from '../../../services/zone';
import { formatPace } from '../format/format.utils';
import { OPEN_TOP } from '../../../services/default-zones';

/** The athlete values a zone system can be anchored on. */
type ReferenceKey =
  | 'ftp'
  | 'vo2maxPower'
  | 'functionalThresholdPace'
  | 'vo2maxPace'
  | 'criticalSwimSpeed'
  | 'pace5k'
  | 'pace10k'
  | 'paceHalfMarathon'
  | 'paceMarathon'
  | 'lthr'
  | 'maxHr';

/** The values zones are computed from: a saved user, or an unsaved draft (where null = cleared). */
export type ReferenceValues = { [K in ReferenceKey]?: User[K] | null } & {
  customZoneReferenceValues?: Record<string, number | null> | null;
};

/** A resolved reference: power in watts, pace in seconds per `distanceM`, or a plain number. */
export interface ZoneReference {
  kind: 'power' | 'pace' | 'number';
  value: number;
  unit: string;
  distanceM: number;
}

export interface ZoneRangeText {
  main: string;
  /** Running only: the same range as a 400 m split. */
  split?: string;
}

const PER_KM = (value: number | null | undefined): ZoneReference | null =>
  value ? { kind: 'pace', value, unit: '/km', distanceM: 1000 } : null;
const BPM = (value: number | null | undefined): ZoneReference | null =>
  value ? { kind: 'number', value, unit: 'bpm', distanceM: 0 } : null;
const WATTS = (value: number | null | undefined): ZoneReference | null =>
  value ? { kind: 'power', value, unit: 'W', distanceM: 0 } : null;

/** Which athlete value a system (or, with `null`, Koval's default zones for the sport) is computed from. */
export function resolveReference(
  sys: ZoneSystem | null,
  sport: SportType,
  v: ReferenceValues,
): ZoneReference | null {
  if (!sys) {
    if (sport === 'CYCLING') return WATTS(v.ftp);
    if (sport === 'RUNNING') return PER_KM(v.functionalThresholdPace);
    return v.criticalSwimSpeed
      ? { kind: 'pace', value: v.criticalSwimSpeed, unit: '/100m', distanceM: 100 }
      : null;
  }
  switch (sys.referenceType) {
    case 'FTP':
      return WATTS(v.ftp);
    case 'VO2MAX_POWER':
      return WATTS(v.vo2maxPower);
    case 'THRESHOLD_PACE':
      return PER_KM(v.functionalThresholdPace);
    case 'VO2MAX_PACE':
      return PER_KM(v.vo2maxPace);
    case 'PACE_5K':
      return PER_KM(v.pace5k);
    case 'PACE_10K':
      return PER_KM(v.pace10k);
    case 'PACE_HALF_MARATHON':
      return PER_KM(v.paceHalfMarathon);
    case 'PACE_MARATHON':
      return PER_KM(v.paceMarathon);
    case 'CSS':
      return v.criticalSwimSpeed
        ? { kind: 'pace', value: v.criticalSwimSpeed, unit: '/100m', distanceM: 100 }
        : null;
    case 'THRESHOLD_HR':
      return BPM(v.lthr);
    case 'MAX_HR':
      return BPM(v.maxHr);
    case 'CUSTOM':
      return customReference(sys, v);
    default:
      return null;
  }
}

/** The pace a custom reference unit stands for ("min/km", "/100 m", "sec/mi"), or null. */
export function customPaceUnit(
  referenceUnit: string | null | undefined,
): { unit: string; distanceM: number } | null {
  const lower = (referenceUnit ?? '').toLowerCase().replace(/\s+/g, '');
  if (lower.includes('/100m')) return { unit: '/100m', distanceM: 100 };
  if (lower.includes('/mi')) return { unit: '/mi', distanceM: 1609.34 };
  if (lower.includes('/km')) return { unit: '/km', distanceM: 1000 };
  return null;
}

function customReference(sys: ZoneSystem, v: ReferenceValues): ZoneReference | null {
  const value = sys.id ? v.customZoneReferenceValues?.[sys.id] : undefined;
  if (!value) return null;
  const pace = customPaceUnit(sys.referenceUnit);
  if (pace) return { kind: 'pace', value, ...pace };
  return { kind: 'number', value, unit: sys.referenceUnit ?? '', distanceM: 0 };
}

/** A zone whose upper bound is open (the top cycling/running zone, stored with a high of 200%+). */
export function isOpenTop(zone: Zone): boolean {
  return zone.high >= OPEN_TOP;
}

/** The zone's absolute range for a reference, e.g. "154–210 W", "5:22–4:48 /km", "≥ 420 W". */
export function zoneRange(zone: Zone, ref: ZoneReference): ZoneRangeText {
  if (ref.kind !== 'pace') {
    const lo = Math.round((ref.value * zone.low) / 100);
    const hi = Math.round((ref.value * zone.high) / 100);
    const unit = ref.unit ? ` ${ref.unit}` : '';
    return { main: isOpenTop(zone) ? `≥ ${lo}${unit}` : `${lo}–${hi}${unit}` };
  }
  // A higher percentage is faster, so fewer seconds per distance.
  const range = (scale: number): string => {
    // Open-ended top zone: anything faster than its floor.
    if (isOpenTop(zone)) return `< ${formatPace((ref.value / (zone.low / 100)) * scale)}`;
    const fast = formatPace((ref.value / (zone.high / 100)) * scale);
    if (zone.low <= 0) return `> ${fast}`;
    return `${formatPace((ref.value / (zone.low / 100)) * scale)}–${fast}`;
  };
  return {
    main: `${range(1)} ${ref.unit}`,
    split: ref.distanceM === 1000 ? range(0.4) : undefined,
  };
}

/** Relative width of a zone in the zone bar, so the open-ended zones do not dominate it. */
export function zoneBarWeight(zone: Zone, sport: SportType): number {
  const floor = sport === 'SWIMMING' ? 75 : sport === 'RUNNING' ? 60 : 40;
  const high = isOpenTop(zone) ? zone.low + 30 : zone.high;
  return Math.max(6, high - Math.max(zone.low, floor));
}
