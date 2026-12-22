import { describe, expect, it } from 'vitest';
import { ZoneSystem } from '../../../services/zone';
import { copySystem, isSystemDirty, zoneProblem } from './zone-system-draft';

const system: ZoneSystem = {
  id: 'z1',
  name: 'Bike zones',
  coachId: 'c1',
  sportType: 'CYCLING',
  referenceType: 'FTP',
  zones: [
    { label: 'Z1', low: 0, high: 55 },
    { label: 'Z2', low: 56, high: 75 },
  ],
};

describe('zone system draft', () => {
  it('is dirty only once something changed', () => {
    const draft = copySystem(system);
    expect(isSystemDirty(draft, system)).toBe(false);
    draft.zones[1].high = 80;
    expect(isSystemDirty(draft, system)).toBe(true);
    expect(system.zones[1].high).toBe(75);
  });

  it('ignores an empty description that was not there before', () => {
    const draft = copySystem(system);
    draft.zones[0].description = '';
    expect(isSystemDirty(draft, system)).toBe(false);
  });
});

describe('zoneProblem', () => {
  it('accepts zones that go up', () => {
    expect(zoneProblem(system.zones, 0)).toBeNull();
    expect(zoneProblem(system.zones, 1)).toBeNull();
  });

  it('names an upside-down range, a start below the previous zone and a missing bound', () => {
    expect(zoneProblem([{ label: 'Z1', low: 60, high: 50 }], 0)).toBe('ZONE_MANAGER.PROBLEM_ORDER');
    const back = [
      { label: 'Z1', low: 50, high: 60 },
      { label: 'Z2', low: 40, high: 70 },
    ];
    expect(zoneProblem(back, 1)).toBe('ZONE_MANAGER.PROBLEM_START');
    const empty = [{ label: 'Z1', low: null as unknown as number, high: 60 }];
    expect(zoneProblem(empty, 0)).toBe('ZONE_MANAGER.PROBLEM_EMPTY');
  });
});
