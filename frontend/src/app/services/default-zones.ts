import defaults from './default-zones.json';
import { SportType, Zone, ZoneReferenceType } from './zone';

/**
 * Koval's built-in zones, read from `default-zones.json`: a mirror of the backend
 * `training/zone/ZoneUtils.java` kept identical by `DefaultZonesSyncTest`. The only frontend copy:
 * never redeclare a zone table elsewhere.
 */
interface DefaultSystem {
  referenceType: ZoneReferenceType;
  zones: Zone[];
}

const POWER = defaults.power as Record<SportType, DefaultSystem>;
const HEART_RATE = defaults.heartRate as Record<SportType, DefaultSystem>;

/** A zone `high` at or above this value has no upper limit. */
export const OPEN_TOP = 200;

/** Default power/pace zones per sport (% FTP, % threshold-pace speed, % CSS speed). Shared: never mutate, copy first. */
export const DEFAULT_ZONES_BY_SPORT: Readonly<Record<SportType, Zone[]>> = {
  CYCLING: POWER.CYCLING.zones,
  RUNNING: POWER.RUNNING.zones,
  SWIMMING: POWER.SWIMMING.zones,
};

/** Default heart-rate zones for a sport (Friel % LTHR; swimming % max HR). Shared: never mutate. */
export function defaultHeartRateSystem(sport: SportType): DefaultSystem {
  return HEART_RATE[sport];
}

/** Default % of a warm-up / cool-down block with no target, per sport (brick uses cycling). */
export function warmupPercent(sport: SportType | 'BRICK'): number {
  return defaults.warmupPercent[sport === 'BRICK' ? 'CYCLING' : sport];
}

export function cooldownPercent(sport: SportType | 'BRICK'): number {
  return defaults.cooldownPercent[sport === 'BRICK' ? 'CYCLING' : sport];
}

/**
 * Index of the zone `percent` falls in: the last zone whose `low` it reaches. A gap between two
 * integer ranges (90.5% between 76-90 and 91-105) belongs to the lower zone, below every zone is
 * the lowest zone, above every `high` the top zone; -1 only without zones. Same rule as the
 * backend `ZoneUtils.zoneIndex`.
 */
export function zoneIndex(percent: number, zones: readonly Zone[]): number {
  if (!zones.length) return -1;
  let best = -1;
  let lowest = 0;
  zones.forEach((z, i) => {
    if (z.low < zones[lowest].low) lowest = i;
    if (z.low <= percent && (best < 0 || z.low > zones[best].low)) best = i;
  });
  return best >= 0 ? best : lowest;
}

/**
 * The % a block targeting `zone` is prescribed at: its `target` when set, otherwise 90% of the top
 * of a zone starting at 0, the floor + 10 of an open-ended zone, else the middle of the range.
 * Same rule as the backend `Zone.targetPercent()`.
 */
export function zoneTargetPercent(zone: Zone): number {
  if (zone.target && zone.target > 0) return zone.target;
  if (zone.low <= 0) return Math.round(zone.high * 0.9);
  if (zone.high >= OPEN_TOP) return zone.low + 10;
  return Math.floor((zone.low + zone.high) / 2);
}
