import { SportType, Zone, ZoneReferenceType } from '../../../services/zone';

/** True for heart-rate references (zones in % of LTHR or max HR). */
export function isHeartRateReference(type: ZoneReferenceType | null | undefined): boolean {
  return type === 'THRESHOLD_HR' || type === 'MAX_HR';
}

/** Friel 7-zone model, % LTHR (cycling). Mirrors the backend `ZoneUtils` defaults. */
const CYCLING_LTHR: Zone[] = [
  { label: 'Z1', low: 0, high: 80, description: 'Recovery' },
  { label: 'Z2', low: 81, high: 89, description: 'Aerobic' },
  { label: 'Z3', low: 90, high: 93, description: 'Tempo' },
  { label: 'Z4', low: 94, high: 99, description: 'Sub-threshold' },
  { label: 'Z5a', low: 100, high: 102, description: 'Super-threshold' },
  { label: 'Z5b', low: 103, high: 106, description: 'Aerobic capacity' },
  { label: 'Z5c', low: 107, high: 130, description: 'Anaerobic capacity' },
];

/** Friel 7-zone model, % LTHR (running). */
const RUNNING_LTHR: Zone[] = [
  { label: 'Z1', low: 0, high: 84, description: 'Recovery' },
  { label: 'Z2', low: 85, high: 89, description: 'Aerobic' },
  { label: 'Z3', low: 90, high: 94, description: 'Tempo' },
  { label: 'Z4', low: 95, high: 99, description: 'Sub-threshold' },
  { label: 'Z5a', low: 100, high: 102, description: 'Super-threshold' },
  { label: 'Z5b', low: 103, high: 106, description: 'Aerobic capacity' },
  { label: 'Z5c', low: 107, high: 130, description: 'Anaerobic capacity' },
];

/** 5-zone model, % max HR. */
const MAX_HR_ZONES: Zone[] = [
  { label: 'Z1', low: 0, high: 60, description: 'Recovery' },
  { label: 'Z2', low: 61, high: 70, description: 'Endurance' },
  { label: 'Z3', low: 71, high: 80, description: 'Tempo' },
  { label: 'Z4', low: 81, high: 90, description: 'Threshold' },
  { label: 'Z5', low: 91, high: 100, description: 'VO2max' },
];

/** Default heart-rate zones for a sport and reference (copies, safe to edit). */
export function defaultHeartRateZones(sport: SportType, type: ZoneReferenceType): Zone[] {
  const zones =
    type === 'MAX_HR' ? MAX_HR_ZONES : sport === 'RUNNING' ? RUNNING_LTHR : CYCLING_LTHR;
  return zones.map((z) => ({ ...z }));
}
