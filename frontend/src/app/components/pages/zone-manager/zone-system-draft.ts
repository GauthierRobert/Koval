import { Zone, ZoneSystem } from '../../../services/zone';
import { isHeartRateReference } from './heart-rate-zones';

/** A copy the editor can change freely. */
export function copySystem(system: ZoneSystem): ZoneSystem {
  return { ...system, zones: system.zones.map((z) => ({ ...z })) };
}

/** The first free "Z1, Z2…": the labels may have been renamed, or one in the middle removed. */
export function nextZoneLabel(zones: Zone[]): string {
  const taken = new Set(zones.map((z) => z.label.trim()));
  let n = zones.length + 1;
  while (taken.has(`Z${n}`)) n++;
  return `Z${n}`;
}

/** True when the copy differs from the saved system in something the coach can edit. */
export function isSystemDirty(draft: ZoneSystem, saved: ZoneSystem): boolean {
  return editable(draft) !== editable(saved);
}

function editable(s: ZoneSystem): string {
  return JSON.stringify([
    s.name,
    s.sportType,
    s.referenceType,
    s.referenceName || '',
    s.referenceUnit || '',
    !!s.defaultForSport,
    s.annotations || '',
    s.zones.map((z) => [z.label, z.low, z.high, z.description || '']),
  ]);
}

/**
 * Translation key of what is wrong with a zone's bounds, or null. A value belongs to the last zone
 * whose start it reaches, so starts must go up.
 */
export function zoneProblem(zones: Zone[], index: number): string | null {
  const zone = zones[index];
  if (!zone.label.trim()) return 'ZONE_MANAGER.PROBLEM_LABEL';
  if (zone.low == null || zone.high == null) return 'ZONE_MANAGER.PROBLEM_EMPTY';
  if (!Number.isInteger(zone.low) || !Number.isInteger(zone.high)) {
    return 'ZONE_MANAGER.PROBLEM_WHOLE';
  }
  if (zone.low < 0 || zone.high < zone.low) return 'ZONE_MANAGER.PROBLEM_ORDER';
  const previous = zones[index - 1];
  if (previous && previous.low != null && zone.low <= previous.low) {
    return 'ZONE_MANAGER.PROBLEM_START';
  }
  return null;
}

/** Something the coach may not have meant, though the system can be saved. */
export interface ZoneNotice {
  key: string;
  params: Record<string, string | number>;
}

/**
 * What a zone's bounds do next to the one before it. Overlaps and gaps are allowed: a value always
 * belongs to the last zone whose start it reaches, which is what the notice spells out.
 */
export function zoneNotice(zones: Zone[], index: number): ZoneNotice | null {
  const zone = zones[index];
  const label = zone.label.trim();
  if (zones.some((z, i) => i < index && z.label.trim() === label)) {
    return { key: 'ZONE_MANAGER.NOTICE_SAME_LABEL', params: { label } };
  }
  if (targetIsOutside(zone)) {
    return { key: 'ZONE_MANAGER.NOTICE_TARGET', params: { target: zone.target!, label } };
  }
  const previous = zones[index - 1];
  if (!previous) return null;
  const before = previous.label.trim();
  if (zone.low < previous.high) {
    return { key: 'ZONE_MANAGER.NOTICE_OVERLAP', params: { before, label, from: zone.low } };
  }
  if (zone.low > previous.high + 1) {
    return {
      key: 'ZONE_MANAGER.NOTICE_GAP',
      params: { before, from: previous.high, to: zone.low },
    };
  }
  return null;
}

function targetIsOutside(zone: Zone): boolean {
  return !!zone.target && (zone.target < zone.low || zone.target > zone.high);
}

/** The system as it is stored: trimmed, without a workout target its zone no longer contains. */
export function toSaved(draft: ZoneSystem): ZoneSystem {
  return {
    ...draft,
    name: draft.name.trim(),
    zones: draft.zones.map((z) => ({
      ...z,
      label: z.label.trim(),
      target: targetIsOutside(z) ? undefined : z.target,
    })),
  };
}

/**
 * The system that stops being the default when `draft` becomes it. A sport has two defaults: one
 * for workout targets (power, pace) and one for heart rate.
 */
export function replacedDefault(draft: ZoneSystem, all: ZoneSystem[]): ZoneSystem | null {
  const heartRate = isHeartRateReference(draft.referenceType);
  return (
    all.find(
      (s) =>
        s.defaultForSport &&
        s.id !== draft.id &&
        s.sportType === draft.sportType &&
        isHeartRateReference(s.referenceType) === heartRate,
    ) ?? null
  );
}
