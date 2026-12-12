import { GhostCurve, isGhostCurve } from './ghost-ride';

/** What is remembered about a route between rides: best climb times and the ghost. */
export interface RouteRecords {
  /** Route length (m) the records were set on: a redrawn route starts afresh. */
  length: number;
  /** Best time per climb, seconds (null: never ridden to the top). */
  climbs: (number | null)[];
  ghost?: GhostCurve;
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

/** Reads what a store holds, dropping anything malformed or set on another route shape. */
export function sanitizeRecords(raw: unknown, length: number): RouteRecords {
  const fresh: RouteRecords = { length: Math.round(length), climbs: [] };
  const saved = raw as Partial<RouteRecords> | undefined;
  if (!saved || saved.length !== fresh.length) return fresh;
  if (Array.isArray(saved.climbs))
    fresh.climbs = saved.climbs.map((s) => (typeof s === 'number' && s > 0 ? s : null));
  if (isGhostCurve(saved.ghost)) fresh.ghost = saved.ghost;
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
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  };
  return {
    load: (mapId, length) => sanitizeRecords(readAll()[mapId], length),
    save: (mapId, records) => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [mapId]: records }));
      } catch {
        // Private mode or storage full.
      }
    },
  };
}
