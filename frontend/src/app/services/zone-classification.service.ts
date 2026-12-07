import { Injectable } from '@angular/core';
import { Zone, ZoneSystem, SportType } from './zone';
import { User } from './auth.service';
import { WorkoutBlock } from '../models/training.model';
import { DEFAULT_ZONES_BY_SPORT, zoneIndex, zoneTargetPercent } from './default-zones';

/**
 * Color stops along the intensity-percent axis, per sport. Stops are positioned so that each sport's
 * default zone targets (`default-zones.json`) land on a distinct palette color: Z2→blue, Z3→green,
 * Z4→yellow, Z5→orange, and for cycling Z6→red, Z7→dark red. Run/swim (5 zones) reserve red / dark
 * red for efforts well above their Z5 target.
 */
export const INTENSITY_COLOR_STOPS_BY_SPORT: Record<
  SportType,
  ReadonlyArray<{ percent: number; hex: string }>
> = {
  CYCLING: [
    { percent: 0, hex: '#b2bec3' }, // gray      — recovery
    { percent: 67, hex: '#3498db' }, // blue      — endurance (Z2 target 65)
    { percent: 80, hex: '#2ecc71' }, // green     — tempo     (Z3 target 83)
    { percent: 90, hex: '#f1c40f' }, // yellow    — threshold (Z4 target 98)
    { percent: 102, hex: '#e67e22' }, // orange    — VO2max    (Z5 target 113)
    { percent: 120, hex: '#e74c3c' }, // red       — anaerobic (Z6 target 135)
    { percent: 150, hex: '#c0392b' }, // dark red  — neuromuscular (Z7 target 175)
  ],
  RUNNING: [
    { percent: 0, hex: '#b2bec3' }, // gray      — Z1 easy      (target 70)
    { percent: 78, hex: '#3498db' }, // blue      — Z2 endurance (target 80)
    { percent: 86, hex: '#2ecc71' }, // green     — Z3 tempo     (target 90)
    { percent: 96, hex: '#f1c40f' }, // yellow    — Z4 threshold (target 100)
    { percent: 105, hex: '#e67e22' }, // orange    — Z5 VO2max    (target 110)
    { percent: 120, hex: '#e74c3c' }, // red       — above Z5
    { percent: 150, hex: '#c0392b' }, // dark red  — extreme
  ],
  SWIMMING: [
    { percent: 0, hex: '#b2bec3' }, // gray      — far below recovery
    { percent: 80, hex: '#b2bec3' }, // gray      — Z1 recovery low (anchor — target 84)
    { percent: 90, hex: '#3498db' }, // blue      — Z2 endurance (target 90)
    { percent: 97, hex: '#2ecc71' }, // green     — Z3 tempo (target 97)
    { percent: 103, hex: '#f1c40f' }, // yellow    — Z4 threshold (target 103)
    { percent: 120, hex: '#e67e22' }, // orange    — Z5 VO2max (target 112)
    { percent: 140, hex: '#e74c3c' }, // red       — Z5 sprint region
    { percent: 160, hex: '#c0392b' }, // dark red  — extreme
  ],
};

const NEUTRAL_COLOR = '#636e72';
const TRANSITION_COLOR = '#fd79a8';

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.round(Math.max(0, Math.min(255, n)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/**
 * Percent → color along the zone palette (gray → blue → green → yellow → orange → red → dark red).
 * Stops are tuned per sport so zones land on the expected palette color.
 */
export function intensityToColor(percent: number, sport: SportType = 'CYCLING'): string {
  const stops = INTENSITY_COLOR_STOPS_BY_SPORT[sport];
  if (percent <= stops[0].percent) return stops[0].hex;
  if (percent >= stops[stops.length - 1].percent) return stops[stops.length - 1].hex;
  for (let i = 1; i < stops.length; i++) {
    const hi = stops[i];
    if (percent <= hi.percent) {
      const lo = stops[i - 1];
      const t = (percent - lo.percent) / (hi.percent - lo.percent);
      const [lr, lg, lb] = hexToRgb(lo.hex);
      const [hr, hg, hb] = hexToRgb(hi.hex);
      return rgbToHex(lr + (hr - lr) * t, lg + (hg - lg) * t, lb + (hb - lb) * t);
    }
  }
  return stops[stops.length - 1].hex;
}

/** The percent used for coloring a block. RAMP uses mean(start,end). Null when the block has no intensity. */
export function blockColorIntensity(block: WorkoutBlock): number | null {
  if (block.type === 'PAUSE' || block.type === 'FREE' || block.type === 'TRANSITION') return null;
  if (block.type === 'RAMP') {
    const s = block.intensityStart;
    const e = block.intensityEnd;
    if (s == null && e == null) return null;
    return ((s ?? 0) + (e ?? 0)) / 2;
  }
  return block.intensityTarget ?? null;
}

/** Color for a WorkoutBlock — intensity spectrum when available, neutral otherwise. Pure. */
export function blockColor(block: WorkoutBlock, sport: SportType = 'CYCLING'): string {
  if (block.type === 'TRANSITION') return TRANSITION_COLOR;
  const intensity = blockColorIntensity(block);
  if (intensity == null) return NEUTRAL_COLOR;
  return intensityToColor(intensity, sport);
}

@Injectable({ providedIn: 'root' })
export class ZoneClassificationService {
  readonly WALKING_ZONE_INDEX = -1;
  readonly WALKING_COLOR = '#78909c';
  readonly WALKING_LABEL = 'Walk';
  readonly WALKING_DESCRIPTION = 'Walking';

  /** Absolute speed threshold for running — below this = walking (m/s) */
  readonly RUNNING_WALK_THRESHOLD_MS = 5 / 3.6;

  /** Koval's built-in power/pace zones (see `default-zones.ts`, mirrored from the backend). */
  readonly defaultZonesBySport: Readonly<Record<SportType, Zone[]>> = DEFAULT_ZONES_BY_SPORT;

  /** Convert a FitRecord's primary metric to a percentage of the reference value. */
  recordPercent(power: number, speed: number, sport: SportType, referenceValue: number): number {
    if (sport === 'CYCLING') return (power / referenceValue) * 100;
    return (speed / referenceValue) * 100;
  }

  /**
   * Find which zone index a given percentage falls into: the last zone whose `low` it reaches
   * (shared rule with the backend, see `zoneIndex` in `default-zones.ts`). 90% on the default
   * cycling zones is Z3 (76-90), 91% is Z4; below every zone is the lowest zone.
   */
  classifyZone(percent: number, zones: Zone[]): number {
    return zoneIndex(percent, zones);
  }

  /**
   * Classify a single record, with sport-specific overrides.
   * Running: speed below 5 km/h → walking zone.
   */
  classifyRecord(
    power: number,
    speed: number,
    sport: SportType,
    referenceValue: number,
    zones: Zone[],
  ): number {
    if (sport === 'RUNNING' && speed < this.RUNNING_WALK_THRESHOLD_MS) {
      return this.WALKING_ZONE_INDEX;
    }
    return this.classifyZone(this.recordPercent(power, speed, sport, referenceValue), zones);
  }

  /**
   * Classify a heart-rate sample against heart-rate zones (in % of LTHR or max HR).
   * A missing sample (0 bpm) lands in the first zone (-1 is the running walking zone).
   */
  classifyHeartRate(bpm: number, referenceBpm: number, zones: Zone[]): number {
    if (!bpm || bpm <= 0 || referenceBpm <= 0) return 0;
    return this.classifyZone(Math.round((bpm / referenceBpm) * 100), zones);
  }

  /** Spectrum color from a raw intensity percent. */
  intensityToColor(percent: number, sport: SportType = 'CYCLING'): string {
    return intensityToColor(percent, sport);
  }

  /** Spectrum color for a WorkoutBlock. Uses intensityTarget (mean of start/end for RAMP). */
  blockColor(block: WorkoutBlock, sport: SportType = 'CYCLING'): string {
    return blockColor(block, sport);
  }

  /** Color for a zone — derived from the zone's representative intensity (its target). */
  getZoneColor(zoneIndex: number, zones?: Zone[], sport: SportType = 'CYCLING'): string {
    if (zoneIndex === this.WALKING_ZONE_INDEX) return this.WALKING_COLOR;
    const zs = zones ?? this.defaultZonesBySport[sport];
    const z = zs[zoneIndex];
    if (!z) return intensityToColor(999, sport);
    return intensityToColor(zoneTargetPercent(z), sport);
  }

  getZoneLabel(zoneIndex: number, zones: Zone[]): string {
    if (zoneIndex === this.WALKING_ZONE_INDEX) return this.WALKING_LABEL;
    return zones[zoneIndex]?.label ?? `Z${zoneIndex + 1}`;
  }

  getZoneDescription(zoneIndex: number, zones: Zone[]): string {
    if (zoneIndex === this.WALKING_ZONE_INDEX) return this.WALKING_DESCRIPTION;
    return zones[zoneIndex]?.description ?? '';
  }

  /**
   * Distance between two zone indices for merge eligibility.
   * Walking zones never merge with regular zones.
   */
  zoneDistance(a: number, b: number): number {
    if ((a === this.WALKING_ZONE_INDEX) !== (b === this.WALKING_ZONE_INDEX)) return Infinity;
    return Math.abs(a - b);
  }

  /** Resolve the effective zones and reference value for a sport + user + optional custom zone system. */
  resolveZonesAndReference(
    sport: SportType,
    user: User | null,
    selectedId: string | null,
    userSystems: ZoneSystem[],
  ): { zones: Zone[]; referenceValue: number; heartRate?: boolean } | null {
    const custom = selectedId ? userSystems.find((s) => s.id === selectedId) : undefined;
    const zones: Zone[] = custom ? custom.zones : this.defaultZonesBySport[sport];

    // Heart-rate systems are anchored on LTHR or max HR (bpm), whatever the sport.
    if (custom && (custom.referenceType === 'THRESHOLD_HR' || custom.referenceType === 'MAX_HR')) {
      const bpm = custom.referenceType === 'THRESHOLD_HR' ? user?.lthr : user?.maxHr;
      return bpm && bpm > 0 ? { zones, referenceValue: bpm, heartRate: true } : null;
    }

    let referenceValue: number | null = null;
    if (sport === 'CYCLING') {
      referenceValue = user?.ftp ?? null;
    } else if (sport === 'RUNNING') {
      const ftpPace = user?.functionalThresholdPace;
      referenceValue = ftpPace ? 1000 / ftpPace : null;
    } else if (sport === 'SWIMMING') {
      const css = user?.criticalSwimSpeed;
      referenceValue = css ? 100 / css : null;
    }

    if (!referenceValue || referenceValue <= 0) return null;
    return { zones, referenceValue };
  }
}
