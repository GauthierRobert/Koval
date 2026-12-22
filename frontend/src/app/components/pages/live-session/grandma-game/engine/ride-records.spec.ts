import { afterEach, describe, expect, it } from 'vitest';
import {
  keepGhost,
  localRecordStore,
  MAX_GHOSTS,
  ROADS_VERSION,
  RouteRecords,
  sanitizeRecords,
} from './ride-records';

describe('sanitizeRecords', () => {
  it('starts afresh when nothing is stored or the route changed length', () => {
    const fresh = { length: 8750, climbs: [], roads: ROADS_VERSION };
    expect(sanitizeRecords(undefined, 8750.4)).toEqual(fresh);
    expect(sanitizeRecords({ length: 9000, climbs: [120] }, 8750)).toEqual(fresh);
  });

  it('keeps valid climb times and ghosts, drops rubbish', () => {
    const ghost = { step: 5, dist: [0, 40, 81] };
    const records = sanitizeRecords(
      {
        length: 8750,
        climbs: [120.5, 'x', -3, null],
        ghosts: { 'P1>P1-P2': ghost, bad: 3 },
        roads: ROADS_VERSION,
      },
      8750,
    );
    expect(records.climbs).toEqual([120.5, null, null, null]);
    expect(records.ghosts).toEqual({ 'P1>P1-P2': ghost });
    expect(sanitizeRecords({ length: 8750, bestLap: 1100.5 }, 8750).bestLap).toBe(1100.5);
    expect(sanitizeRecords({ length: 8750, bestLap: 'fast' }, 8750).bestLap).toBeUndefined();
  });

  it('lets go of a ghost saved before each start had its own', () => {
    const old = sanitizeRecords({ length: 0, ghost: { step: 5, dist: [0, 40, 81] } }, 0);
    expect(old.ghosts).toBeUndefined();
    expect('ghost' in old).toBe(false);
  });

  it('keeps the ghosts of the starts ridden last', () => {
    const records: RouteRecords = { length: 0, climbs: [] };
    const curve = { step: 5, dist: [0, 40] };
    for (let i = 0; i < MAX_GHOSTS + 3; i++) keepGhost(records, `start${i}`, curve);
    keepGhost(records, 'start5', curve);
    const kept = Object.keys(records.ghosts!);
    expect(kept).toHaveLength(MAX_GHOSTS);
    expect(kept).not.toContain('start0');
    expect(kept[kept.length - 1]).toBe('start5');
    keepGhost(records, 'start5', undefined);
    expect(records.ghosts!['start5']).toBeUndefined();
  });
});

describe('records of roads redrawn since they were set', () => {
  const KEY = 'koval.grandmaGame.records';
  afterEach(() => localStorage.clear());

  const old = {
    'A2-A5>0': 312.4,
    'A3-A5<1': 250,
    'A5-L1>0': 600,
    'T3-T5<0': 410,
    'T5-L8>2': 95.5,
    'L8-L1<0': 700,
    'L8-L6>1': 333,
    // Every other road was redrawn too (version 2), but the famous climbs are as they were.
    'A2-A4>0': 201,
    'P1-P2<0': 88,
    'L8-L10>0': 140,
    'climb:ghisallo': 1500,
    'climb:sormano': 900,
  };
  const kept = {
    'climb:ghisallo': 1500,
    'climb:sormano': 900,
  };

  it('drops their climb times and keeps the famous climbs', () => {
    const records = sanitizeRecords({ length: 0, climbs: [], byKey: old }, 0);
    expect(records.byKey).toEqual(kept);
    expect(records.roads).toBe(ROADS_VERSION);
  });

  it('drops the times of version 1 too, since every road was redrawn', () => {
    const v1 = { 'A2-A4>0': 201, 'climb:sormano': 900 };
    const records = sanitizeRecords({ length: 0, climbs: [], byKey: v1, roads: 1 }, 0);
    expect(records.byKey).toEqual({ 'climb:sormano': 900 });
  });

  it('does it once: a time set since on a redrawn road stays', () => {
    const since = { ...kept, 'A2-A5>0': 298.1, 'T5-L8<0': 77, 'P1-P2<0': 81 };
    const records = sanitizeRecords(
      { length: 0, climbs: [], byKey: since, roads: ROADS_VERSION },
      0,
    );
    expect(records.byKey).toEqual(since);
  });

  it('keeps the ghosts ridden on the roads as they are', () => {
    const ghost = { step: 5, dist: [0, 40, 81], roads: ['A2-A5>'], ends: [5000] };
    const saved = { length: 0, climbs: [], ghosts: { 'A2>A2-A5': ghost } };
    expect(sanitizeRecords({ ...saved, roads: ROADS_VERSION }, 0).ghosts).toEqual({
      'A2>A2-A5': ghost,
    });
    // Ridden on roads of other lengths: a duel with it would mean nothing.
    expect(sanitizeRecords({ ...saved, roads: 1 }, 0).ghosts).toBeUndefined();
  });

  it('writes the cleaned records back when they are loaded, old ghosts let go', () => {
    const ghost = { step: 5, dist: [0, 40, 81], roads: ['A2-A5>'], ends: [5000] };
    const stored = { world: { length: 0, climbs: [], byKey: old, ghosts: { 'A2>A2-A5': ghost } } };
    localStorage.setItem(KEY, JSON.stringify(stored));
    const store = localRecordStore();
    expect(store.load('world', 0).byKey).toEqual(kept);
    const after = JSON.parse(localStorage.getItem(KEY)!).world;
    expect(after.byKey).toEqual(kept);
    expect(after.roads).toBe(ROADS_VERSION);
    expect(after.ghosts).toBeUndefined();
    // The rider then sets a time on a redrawn road: the next load keeps it.
    const records = store.load('world', 0);
    records.byKey = { ...records.byKey, 'A2-A5>0': 280 };
    store.save('world', records);
    expect(localRecordStore().load('world', 0).byKey).toEqual({ ...kept, 'A2-A5>0': 280 });
  });
});
