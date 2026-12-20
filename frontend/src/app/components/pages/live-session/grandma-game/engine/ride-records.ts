import { readGameItem, writeGameItem } from '../game-storage';
import { GhostCurve, isGhostCurve } from './ghost-ride';

/** What is remembered about a route between rides: best climb times and the ghost. */
export interface RouteRecords {
  /** Route length (m) the records were set on: a redrawn route starts afresh. */
  length: number;
  /** Best time per climb, seconds (null: never ridden to the top). */
  climbs: (number | null)[];
  /** Your best ride from each start (place and first road), the last few ridden. */
  ghosts?: Record<string, GhostCurve>;
  /** Fastest lap (or run of a point-to-point route), seconds. */
  bestLap?: number;
  /** Best time per climb, seconds, by climb key (rides through the world). */
  byKey?: Record<string, number>;
  /** The design of the world's roads these times were set on (see `ROADS_VERSION`). */
  roads?: number;
}

export interface RecordStore {
  load(mapId: string, length: number): RouteRecords;
  save(mapId: string, records: RouteRecords): void;
}

const KEY = 'koval.grandmaGame.records';
/**
 * Bumped when roads of the world are redrawn: the climbs found on them are no longer the
 * climbs the stored times were set on. Records of an older design lose those times, once.
 */
export const ROADS_VERSION = 2;
/**
 * The roads redrawn for each version, by id (`*`: every road). Famous climbs (`climb:<id>`)
 * keep their times.
 */
const REDRAWN_ROADS: Record<number, readonly string[]> = {
  1: ['A2-A5', 'A3-A5', 'A5-L1', 'T3-T5', 'T5-L8', 'L8-L1', 'L8-L6'],
  // Every road laid out again from pieces, with its tunnels, bridges and villages.
  2: ['*'],
};
/** Ghosts ridden before this version rode roads of other lengths: they are let go. */
const GHOSTS_SINCE = 2;

/** `byKey` without the climbs of the roads redrawn since version `known` (`road>0`, `road<1`…). */
function onCurrentRoads(byKey: Record<string, number>, known: number): Record<string, number> {
  const redrawn = Object.entries(REDRAWN_ROADS)
    .filter(([version]) => Number(version) > known)
    .flatMap(([, roads]) => roads);
  const gone = (key: string) =>
    redrawn.some(
      (r) =>
        (r === '*' && !key.startsWith('climb:')) ||
        key.startsWith(`${r}>`) ||
        key.startsWith(`${r}<`),
    );
  return Object.fromEntries(Object.entries(byKey).filter(([key]) => !gone(key)));
}
/** Ghosts kept, the starts ridden last: each is a few kilobytes. */
export const MAX_GHOSTS = 12;

/** Puts `curve` (or nothing) as the ghost of a start, the most recent last. */
export function keepGhost(
  records: RouteRecords,
  start: string,
  curve: GhostCurve | undefined,
): void {
  const ghosts = { ...records.ghosts };
  delete ghosts[start];
  if (curve) ghosts[start] = curve;
  records.ghosts = Object.fromEntries(Object.entries(ghosts).slice(-MAX_GHOSTS));
}

/** Reads what a store holds, dropping anything malformed or set on another route shape. */
export function sanitizeRecords(raw: unknown, length: number): RouteRecords {
  const fresh: RouteRecords = { length: Math.round(length), climbs: [], roads: ROADS_VERSION };
  const saved = raw as Partial<RouteRecords> | undefined;
  if (!saved || saved.length !== fresh.length) return fresh;
  if (Array.isArray(saved.climbs))
    fresh.climbs = saved.climbs.map((s) => (typeof s === 'number' && s > 0 ? s : null));
  // A ghost saved before each start had its own (`ghost`) raced any ride: it is let go.
  const known = typeof saved.roads === 'number' ? saved.roads : 0;
  if (saved.ghosts && typeof saved.ghosts === 'object' && known >= GHOSTS_SINCE)
    fresh.ghosts = Object.fromEntries(
      Object.entries(saved.ghosts)
        .filter(([, curve]) => isGhostCurve(curve))
        .slice(-MAX_GHOSTS),
    );
  if (typeof saved.bestLap === 'number' && saved.bestLap > 0) fresh.bestLap = saved.bestLap;
  if (saved.byKey && typeof saved.byKey === 'object')
    fresh.byKey = onCurrentRoads(
      Object.fromEntries(
        Object.entries(saved.byKey).filter(([, v]) => typeof v === 'number' && v > 0),
      ),
      known,
    );
  return fresh;
}

/** Records kept in localStorage (failures ignored: then nothing is remembered). */
export function localRecordStore(): RecordStore {
  const readAll = (): Record<string, unknown> => {
    try {
      const raw = JSON.parse(readGameItem(KEY) ?? '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  };
  const save = (mapId: string, records: RouteRecords) =>
    writeGameItem(KEY, JSON.stringify({ ...readAll(), [mapId]: records }));
  return {
    load: (mapId, length) => {
      const stored = readAll()[mapId] as Partial<RouteRecords> | undefined;
      const records = sanitizeRecords(stored, length);
      // Times of an older world were just let go: written back, so it is done once for all.
      if (stored?.byKey && stored.roads !== records.roads) save(mapId, records);
      return records;
    },
    save,
  };
}
