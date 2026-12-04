import { describe, expect, it } from 'vitest';
import { SensorFusion, STALE_AFTER_MS } from './sensor-fusion.util';

describe('SensorFusion', () => {
  it('prefers dedicated sensors over the trainer', () => {
    const f = new SensorFusion();
    f.update('trainer', { power: 240, cadence: 88, speed: 31, heartRate: 0 }, 0);
    f.update('powerMeter', { power: 228, cadence: 90 }, 0);
    f.update('heartRate', { heartRate: 150 }, 0);
    expect(f.snapshot(500)).toMatchObject({ power: 228, cadence: 90, speed: 31, heartRate: 150 });
  });

  it('falls back to the next source when the preferred one goes stale', () => {
    const f = new SensorFusion();
    f.update('powerMeter', { power: 228 }, 0);
    f.update('trainer', { power: 240 }, STALE_AFTER_MS);
    expect(f.snapshot(STALE_AFTER_MS + 1).power).toBe(240);
  });

  it('zeroes stale data and omits heart rate', () => {
    const f = new SensorFusion();
    f.update('trainer', { power: 240, cadence: 88, speed: 31 }, 0);
    f.update('heartRate', { heartRate: 150 }, 0);
    const s = f.snapshot(STALE_AFTER_MS + 1);
    expect(s).toMatchObject({ power: 0, cadence: 0, speed: 0 });
    expect(s.heartRate).toBeUndefined();
  });

  it('forgets a cleared source', () => {
    const f = new SensorFusion();
    f.update('simulation', { power: 200 }, 0);
    f.clear('simulation');
    expect(f.snapshot(10).power).toBe(0);
  });
});
