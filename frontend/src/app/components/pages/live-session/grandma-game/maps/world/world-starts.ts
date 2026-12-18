/**
 * Where a ride may start: any place of the world, and the road to leave it by (or none: the
 * game picks one). Each region has a place to start from when only the region is chosen.
 */
import type { RouteStart } from '../../engine/world-route';
import { WORLD_INDEX } from './world-map';
import { REGIONS } from './world-regions';
import { Region, RegionId } from './world-types';

export type { RouteStart };

/** The place a region's card starts from. */
export const REGION_STARTS: Record<RegionId, string> = {
  polder: 'P1',
  fjord: 'F1',
  glacier: 'G1',
  icefield: 'I1',
  ardennes: 'A1',
  alpine: 'L1',
  clouds: 'C1',
  toscana: 'T1',
  riviera: 'R1',
  reef: 'U1',
  mesa: 'M1',
  jungle: 'J1',
  flanders: 'V1',
  nord: 'N0',
  lario: 'O2',
  highlands: 'H1',
  sakura: 'K1',
  savanna: 'S1',
  dunes: 'D1',
  volcano: 'Y1',
  moon: 'X1',
};

export const DEFAULT_START: RouteStart = { node: 'P1', road: null };

/** `raw` if it names a place (and, if any, a road leaving it); else the default start. */
export function sanitizeStart(raw: unknown): RouteStart {
  const s = raw as Partial<RouteStart> | null | undefined;
  const node = typeof s?.node === 'string' ? WORLD_INDEX.node(s.node) : undefined;
  if (!node) return { ...DEFAULT_START };
  const road =
    typeof s?.road === 'string' && WORLD_INDEX.roadsAt(node.id).some((r) => r.id === s.road)
      ? s.road
      : null;
  return { node: node.id, road };
}

/** The start of one of the routes of earlier versions of the game. */
export function startOfOldRoute(mapId: unknown): RouteStart | null {
  const node = typeof mapId === 'string' ? REGION_STARTS[mapId as RegionId] : undefined;
  return node ? { node, road: null } : null;
}

export function sameStart(a: RouteStart, b: RouteStart): boolean {
  return a.node === b.node && (a.road ?? null) === (b.road ?? null);
}

/** The region a start lies in. */
export function regionOf(start: RouteStart): Region {
  return REGIONS[WORLD_INDEX.node(start.node)?.region ?? 'polder'];
}
