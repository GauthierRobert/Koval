import { describe, expect, it } from 'vitest';
import { sanitizeRecords } from './ride-records';

describe('sanitizeRecords', () => {
  it('starts afresh when nothing is stored or the route changed length', () => {
    expect(sanitizeRecords(undefined, 8750.4)).toEqual({ length: 8750, climbs: [] });
    expect(sanitizeRecords({ length: 9000, climbs: [120] }, 8750)).toEqual({
      length: 8750,
      climbs: [],
    });
  });

  it('keeps valid climb times and the ghost, drops rubbish', () => {
    const ghost = { step: 5, dist: [0, 40, 81] };
    const records = sanitizeRecords({ length: 8750, climbs: [120.5, 'x', -3, null], ghost }, 8750);
    expect(records.climbs).toEqual([120.5, null, null, null]);
    expect(records.ghost).toEqual(ghost);
    expect(sanitizeRecords({ length: 8750, ghost: { step: 5 } }, 8750).ghost).toBeUndefined();
    expect(sanitizeRecords({ length: 8750, bestLap: 1100.5 }, 8750).bestLap).toBe(1100.5);
    expect(sanitizeRecords({ length: 8750, bestLap: 'fast' }, 8750).bestLap).toBeUndefined();
  });
});
