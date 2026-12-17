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
}

export interface RecordStore {
  load(mapId: string, length: number): RouteRecords;
  save(mapId: string, records: RouteRecords): void;
}

const KEY = 'koval.grandmaGame.records';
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
  const fresh: RouteRecords = { length: Math.round(length), climbs: [] };
  const saved = raw as Partial<RouteRecords> | undefined;
  if (!saved || saved.length !== fresh.length) return fresh;
  if (Array.isArray(saved.climbs))
    fresh.climbs = saved.climbs.map((s) => (typeof s === 'number' && s > 0 ? s : null));
  // A ghost saved before each start had its own (`ghost`) raced any ride: it is let go.
  if (saved.ghosts && typeof saved.ghosts === 'object')
    fresh.ghosts = Object.fromEntries(
      Object.entries(saved.ghosts)
        .filter(([, curve]) => isGhostCurve(curve))
        .slice(-MAX_GHOSTS),
    );
  if (typeof saved.bestLap === 'number' && saved.bestLap > 0) fresh.bestLap = saved.bestLap;
  if (saved.byKey && typeof saved.byKey === 'object')
    fresh.byKey = Object.fromEntries(
      Object.entries(saved.byKey).filter(([, v]) => typeof v === 'number' && v > 0),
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
  return {
    load: (mapId, length) => sanitizeRecords(readAll()[mapId], length),
    save: (mapId, records) =>
      writeGameItem(KEY, JSON.stringify({ ...readAll(), [mapId]: records })),
  };
}
