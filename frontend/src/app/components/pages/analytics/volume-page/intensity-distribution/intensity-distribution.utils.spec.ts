import { describe, expect, it } from 'vitest';
import { IntensityZones } from '../../../../../services/performance-analytics.service';
import { dominantModel, weekColumns, zoneShares } from './intensity-distribution.utils';

const zones = (
  z1: number,
  z2: number,
  z3: number,
  extra: Partial<IntensityZones> = {},
): IntensityZones => ({
  weekStart: '2026-03-02',
  z1Seconds: z1,
  z2Seconds: z2,
  z3Seconds: z3,
  sessions: 1,
  model: null,
  polarizationIndex: null,
  ...extra,
});

describe('zoneShares', () => {
  it('always sums to 100', () => {
    const s = zoneShares(zones(1, 1, 1));
    expect(s.z1 + s.z2 + s.z3).toBe(100);
    expect([s.z1, s.z2, s.z3].sort()).toEqual([33, 33, 34]);
  });

  it('is zero without time', () => {
    expect(zoneShares(zones(0, 0, 0))).toEqual({ z1: 0, z2: 0, z3: 0 });
  });

  it('rounds the largest remainder up', () => {
    expect(zoneShares(zones(7960, 1060, 980))).toEqual({ z1: 80, z2: 10, z3: 10 });
  });
});

describe('weekColumns', () => {
  it('skips empty weeks and adds up the time', () => {
    const cols = weekColumns(
      [zones(5400, 1800, 0), zones(0, 0, 0, { weekStart: '2026-03-09' })],
      (d) => d,
      (week) => week.label,
    );
    expect(cols).toHaveLength(1);
    expect(cols[0].seconds).toBe(7200);
    expect(cols[0].shares).toEqual({ z1: 75, z2: 25, z3: 0 });
  });
});

describe('dominantModel', () => {
  it('picks the most frequent model, the latest on a tie', () => {
    expect(
      dominantModel([
        zones(1, 0, 0, { model: 'PYRAMIDAL' }),
        zones(1, 0, 0, { model: 'POLARIZED' }),
        zones(1, 0, 0, { model: 'PYRAMIDAL' }),
      ]),
    ).toBe('PYRAMIDAL');
    expect(
      dominantModel([
        zones(1, 0, 0, { model: 'PYRAMIDAL' }),
        zones(1, 0, 0, { model: 'POLARIZED' }),
      ]),
    ).toBe('POLARIZED');
  });

  it('is null without named weeks', () => {
    expect(dominantModel([zones(1, 0, 0)])).toBeNull();
  });
});
