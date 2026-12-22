import { Zone, ZoneSystem } from '../../../services/zone';

/** A copy the editor can change freely. */
export function copySystem(system: ZoneSystem): ZoneSystem {
  return { ...system, zones: system.zones.map((z) => ({ ...z })) };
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
  if (zone.low < 0 || zone.high < zone.low) return 'ZONE_MANAGER.PROBLEM_ORDER';
  const previous = zones[index - 1];
  if (previous && previous.low != null && zone.low <= previous.low) {
    return 'ZONE_MANAGER.PROBLEM_START';
  }
  return null;
}
