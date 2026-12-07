import { describe, expect, it } from 'vitest';
import {
  cooldownPercent,
  DEFAULT_ZONES_BY_SPORT,
  defaultHeartRateSystem,
  warmupPercent,
  zoneIndex,
  zoneTargetPercent,
} from './default-zones';

describe('default zones', () => {
  it('gives each power/pace zone a target inside its bounds', () => {
    for (const zones of Object.values(DEFAULT_ZONES_BY_SPORT)) {
      for (const z of zones) {
        expect(z.target).toBeGreaterThanOrEqual(z.low);
        expect(z.target).toBeLessThanOrEqual(z.high);
      }
    }
  });

  it('prescribes a usable recovery target, not the middle of 0-55%', () => {
    expect(zoneTargetPercent(DEFAULT_ZONES_BY_SPORT.CYCLING[0])).toBe(50);
    expect(zoneTargetPercent(DEFAULT_ZONES_BY_SPORT.RUNNING[0])).toBe(70);
    expect(zoneTargetPercent({ label: 'Z1', low: 0, high: 60 })).toBe(54);
    expect(zoneTargetPercent({ label: 'Z7', low: 151, high: 300 })).toBe(161);
    expect(zoneTargetPercent({ label: 'Z3', low: 76, high: 90 })).toBe(83);
  });

  it('keeps swim warm-ups and cool-downs inside swim Z1 or above', () => {
    const z1 = DEFAULT_ZONES_BY_SPORT.SWIMMING[0];
    expect(warmupPercent('SWIMMING')).toBeGreaterThanOrEqual(z1.low);
    expect(cooldownPercent('SWIMMING')).toBeGreaterThanOrEqual(z1.low);
    expect(warmupPercent('BRICK')).toBe(warmupPercent('CYCLING'));
  });

  it('classifies by lower bounds', () => {
    const hr = defaultHeartRateSystem('CYCLING').zones;
    expect(hr[zoneIndex(100, hr)].label).toBe('Z5a');
    expect(hr[zoneIndex(99.6, hr)].label).toBe('Z4');
    expect(zoneIndex(50, [])).toBe(-1);
  });
});
