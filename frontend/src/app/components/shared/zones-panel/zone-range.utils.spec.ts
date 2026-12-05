import { describe, expect, it } from 'vitest';
import { ZoneSystem } from '../../../services/zone';
import { customPaceUnit, resolveReference, zoneBarWeight, zoneRange } from './zone-range.utils';

const sys = (over: Partial<ZoneSystem>): ZoneSystem => ({
  id: 's1',
  name: 'Custom',
  coachId: 'c',
  sportType: 'CYCLING',
  referenceType: 'FTP',
  zones: [],
  ...over,
});

describe('resolveReference', () => {
  it('uses FTP, threshold pace and CSS for the default zones', () => {
    const v = { ftp: 280, functionalThresholdPace: 245, criticalSwimSpeed: 98 };
    expect(resolveReference(null, 'CYCLING', v)).toMatchObject({ kind: 'power', value: 280 });
    expect(resolveReference(null, 'RUNNING', v)).toMatchObject({ kind: 'pace', distanceM: 1000 });
    expect(resolveReference(null, 'SWIMMING', v)).toMatchObject({ unit: '/100m', value: 98 });
  });

  it('returns null when the value is not set', () => {
    expect(resolveReference(null, 'CYCLING', {})).toBeNull();
    expect(
      resolveReference(sys({ referenceType: 'VO2MAX_POWER' }), 'CYCLING', { ftp: 1 }),
    ).toBeNull();
  });

  it('reads custom values by system id and detects pace units', () => {
    const v = { customZoneReferenceValues: { s1: 300 } };
    expect(
      resolveReference(sys({ referenceType: 'CUSTOM', referenceUnit: 'sec/km' }), 'RUNNING', v),
    ).toMatchObject({ kind: 'pace', unit: '/km' });
    expect(
      resolveReference(sys({ referenceType: 'CUSTOM', referenceUnit: 'bpm' }), 'CYCLING', v),
    ).toMatchObject({ kind: 'number', unit: 'bpm', value: 300 });
  });
});

describe('zoneRange', () => {
  const watts = { kind: 'power' as const, value: 280, unit: 'W', distanceM: 0 };
  const perKm = { kind: 'pace' as const, value: 245, unit: '/km', distanceM: 1000 };

  it('formats power ranges, open at the top', () => {
    expect(zoneRange({ label: 'Z2', low: 55, high: 75 }, watts).main).toBe('154–210 W');
    expect(zoneRange({ label: 'Z7', low: 150, high: 300 }, watts).main).toBe('≥ 420 W');
  });

  it('formats paces slow to fast, with a 400 m split for per-km paces', () => {
    const r = zoneRange({ label: 'Z4', low: 95, high: 105 }, perKm);
    expect(r.main).toBe('4:18–3:53 /km');
    expect(r.split).toBe('1:43–1:33');
    expect(zoneRange({ label: 'Z1', low: 0, high: 75 }, perKm).main).toBe('> 5:27 /km');
  });

  it('gives no split for swim paces', () => {
    const css = { kind: 'pace' as const, value: 98, unit: '/100m', distanceM: 100 };
    expect(zoneRange({ label: 'Z4', low: 100, high: 105 }, css).split).toBeUndefined();
  });
});

describe('zoneBarWeight', () => {
  it('caps open-ended zones', () => {
    expect(zoneBarWeight({ label: 'Z7', low: 150, high: 300 }, 'CYCLING')).toBe(30);
    expect(zoneBarWeight({ label: 'Z1', low: 0, high: 55 }, 'CYCLING')).toBe(15);
  });
});

describe('customPaceUnit', () => {
  it('recognises pace units however they are written', () => {
    expect(customPaceUnit('min/km')).toEqual({ unit: '/km', distanceM: 1000 });
    expect(customPaceUnit('sec / 100 m')).toEqual({ unit: '/100m', distanceM: 100 });
    expect(customPaceUnit('/mi')).toEqual({ unit: '/mi', distanceM: 1609.34 });
  });

  it('returns null for a non-pace unit', () => {
    expect(customPaceUnit('W')).toBeNull();
    expect(customPaceUnit(undefined)).toBeNull();
  });
});
