import { defaultHeartRateSystem } from '../../../services/default-zones';
import { SportType, Zone, ZoneReferenceType } from '../../../services/zone';

/** True for heart-rate references (zones in % of LTHR or max HR). */
export function isHeartRateReference(type: ZoneReferenceType | null | undefined): boolean {
  return type === 'THRESHOLD_HR' || type === 'MAX_HR';
}

/** Default heart-rate zones for a sport and reference (copies, safe to edit). */
export function defaultHeartRateZones(sport: SportType, type: ZoneReferenceType): Zone[] {
  // Koval's defaults (`default-zones.json`): Friel % LTHR for bike and run, % max HR for swim.
  const zones =
    type === 'MAX_HR'
      ? defaultHeartRateSystem('SWIMMING').zones
      : defaultHeartRateSystem(sport === 'RUNNING' ? 'RUNNING' : 'CYCLING').zones;
  return zones.map((z) => ({ ...z }));
}
