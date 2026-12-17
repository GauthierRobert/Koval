import { describe, expect, it } from 'vitest';
import { keepGhost, MAX_GHOSTS, RouteRecords, sanitizeRecords } from './ride-records';

describe('sanitizeRecords', () => {
  it('starts afresh when nothing is stored or the route changed length', () => {
    expect(sanitizeRecords(undefined, 8750.4)).toEqual({ length: 8750, climbs: [] });
    expect(sanitizeRecords({ length: 9000, climbs: [120] }, 8750)).toEqual({
      length: 8750,
      climbs: [],
    });
  });

  it('keeps valid climb times and ghosts, drops rubbish', () => {
    const ghost = { step: 5, dist: [0, 40, 81] };
    const records = sanitizeRecords(
      { length: 8750, climbs: [120.5, 'x', -3, null], ghosts: { 'P1>P1-P2': ghost, bad: 3 } },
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
