import { describe, expect, it } from 'vitest';
import { ZoneSystem } from '../../../services/zone';
import {
  copySystem,
  isSystemDirty,
  nextZoneLabel,
  replacedDefault,
  toSaved,
  zoneNotice,
  zoneProblem,
} from './zone-system-draft';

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

describe('nextZoneLabel', () => {
  it('takes the first free name, also after one in the middle was removed', () => {
    const zones = system.zones;
    expect(nextZoneLabel(zones)).toBe('Z3');
    expect(nextZoneLabel([zones[0], { ...zones[1], label: 'Z3' }])).toBe('Z4');
    expect(nextZoneLabel([])).toBe('Z1');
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

  it('wants whole numbers, as they are stored', () => {
    expect(zoneProblem([{ label: 'Z1', low: 0, high: 55.5 }], 0)).toBe(
      'ZONE_MANAGER.PROBLEM_WHOLE',
    );
  });
});

describe('zoneNotice', () => {
  const next = (low: number, high = 90, label = 'Z2') =>
    zoneNotice(
      [
        { label: 'Z1', low: 0, high: 55 },
        { label, low, high },
      ],
      1,
    );

  it('says nothing for zones that touch', () => {
    expect(next(55)).toBeNull();
    expect(next(56)).toBeNull();
  });

  it('spells out overlaps and gaps', () => {
    expect(next(50)).toEqual({
      key: 'ZONE_MANAGER.NOTICE_OVERLAP',
      params: { before: 'Z1', label: 'Z2', from: 50 },
    });
    expect(next(60)).toEqual({
      key: 'ZONE_MANAGER.NOTICE_GAP',
      params: { before: 'Z1', from: 55, to: 60 },
    });
  });

  it('warns about a label used twice and a workout target left outside', () => {
    expect(next(56, 90, 'Z1 ')?.key).toBe('ZONE_MANAGER.NOTICE_SAME_LABEL');
    expect(zoneNotice([{ label: 'Z1', low: 0, high: 40, target: 50 }], 0)?.key).toBe(
      'ZONE_MANAGER.NOTICE_TARGET',
    );
  });
});

describe('toSaved', () => {
  it('trims names and drops a workout target its zone no longer contains', () => {
    const saved = toSaved({
      ...system,
      name: ' Bike ',
      zones: [
        { label: ' Z1', low: 0, high: 40, target: 50 },
        { label: 'Z2', low: 41, high: 75, target: 65 },
      ],
    });
    expect(saved.name).toBe('Bike');
    expect(saved.zones.map((z) => [z.label, z.target])).toEqual([
      ['Z1', undefined],
      ['Z2', 65],
    ]);
  });
});

describe('replacedDefault', () => {
  it('finds the default of the same sport and kind', () => {
    const power = { ...system, id: 'p', defaultForSport: true };
    const heart = { ...power, id: 'h', referenceType: 'MAX_HR' as const };
    const run = { ...power, id: 'r', sportType: 'RUNNING' as const };
    expect(replacedDefault(system, [run, heart, power])?.id).toBe('p');
    expect(replacedDefault({ ...system, referenceType: 'THRESHOLD_HR' }, [power, heart])?.id).toBe(
      'h',
    );
    expect(replacedDefault(power, [power, run])).toBeNull();
  });
});
