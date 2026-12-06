import { describe, expect, it } from 'vitest';
import { ZoneClassificationService } from './zone-classification.service';
import { ZoneSystem } from './zone';
import { User } from './auth.service';
import { defaultHeartRateZones } from '../components/pages/zone-manager/heart-rate-zones';
import { resolveReference } from '../components/shared/zones-panel/zone-range.utils';

const hrSystem = (referenceType: 'THRESHOLD_HR' | 'MAX_HR'): ZoneSystem => ({
  id: 'hr',
  name: 'HR',
  coachId: 'c',
  sportType: 'RUNNING',
  referenceType,
  zones: defaultHeartRateZones('RUNNING', referenceType),
});

describe('heart-rate zones', () => {
  const cls = new ZoneClassificationService();
  const user = { lthr: 170, maxHr: 190 } as User;

  it('resolves an LTHR system to the athlete threshold heart rate', () => {
    const r = cls.resolveZonesAndReference('RUNNING', user, 'hr', [hrSystem('THRESHOLD_HR')]);
    expect(r).toMatchObject({ referenceValue: 170, heartRate: true });
    expect(
      cls.resolveZonesAndReference('RUNNING', user, 'hr', [hrSystem('MAX_HR')])?.referenceValue,
    ).toBe(190);
  });

  it('has no reference without the heart-rate value', () => {
    expect(
      cls.resolveZonesAndReference('RUNNING', {} as User, 'hr', [hrSystem('THRESHOLD_HR')]),
    ).toBeNull();
  });

  it('classifies samples by % of LTHR (Friel running zones)', () => {
    const zones = defaultHeartRateZones('RUNNING', 'THRESHOLD_HR');
    expect(zones[cls.classifyHeartRate(140, 170, zones)].label).toBe('Z1'); // 82%
    expect(zones[cls.classifyHeartRate(150, 170, zones)].label).toBe('Z2'); // 88%
    expect(zones[cls.classifyHeartRate(170, 170, zones)].label).toBe('Z5a'); // 100%
    expect(zones[cls.classifyHeartRate(220, 170, zones)].label).toBe('Z5c');
  });

  it('shows heart-rate zone ranges in bpm', () => {
    const ref = resolveReference(hrSystem('THRESHOLD_HR'), 'RUNNING', { lthr: 170 });
    expect(ref).toEqual({ kind: 'number', value: 170, unit: 'bpm', distanceM: 0 });
  });
});
