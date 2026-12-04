import { describe, expect, it } from 'vitest';
import { FitRecord } from '../../../services/metrics.service';
import {
  computeBestEfforts,
  computeIntensityProfile,
  computeSessionOverview,
  formatClock,
  formatPace,
  intensityBand,
  loadLevel,
} from './session-overview.utils';
import { ZoneDistEntry } from './zone-distribution-panel/zone-distribution-panel.component';

function makeRecords(durationSec: number, sample: (t: number) => Partial<FitRecord>): FitRecord[] {
  const out: FitRecord[] = [];
  for (let t = 0; t < durationSec; t++) {
    out.push({
      timestamp: t,
      power: 0,
      heartRate: 0,
      cadence: 0,
      speed: 0,
      distance: 0,
      ...sample(t),
    });
  }
  return out;
}

const zone = (label: string, seconds: number): ZoneDistEntry => ({
  label,
  description: '',
  color: '',
  seconds,
  percentage: 0,
});

describe('computeSessionOverview', () => {
  it('sums distance, climbing above the noise threshold, work and maxima', () => {
    // 100 s at 200 W, 5 m/s, climbing 0.5 m/s for the first 40 s then flat with 1 m jitter.
    const records = makeRecords(100, (t) => ({
      power: 200,
      heartRate: 120 + (t === 50 ? 40 : 0),
      speed: 5,
      distance: t * 5,
      elevation: t < 40 ? 100 + t * 0.5 : 120 + (t % 2),
    }));
    const o = computeSessionOverview(records);
    expect(o.distanceMeters).toBe(495);
    expect(o.elevationGainMeters).toBe(20);
    expect(o.workKj).toBe(20); // 200 W × 99 s ≈ 19.8 kJ
    expect(o.maxHR).toBe(160);
    expect(o.hasPower).toBe(true);
    expect(o.hasElevation).toBe(true);
  });
});

describe('computeBestEfforts', () => {
  it('finds the best power window and where it happened', () => {
    // Steady 150 W with a 60 s block at 400 W starting at t=300.
    const records = makeRecords(1200, (t) => ({ power: t >= 300 && t < 360 ? 400 : 150 }));
    const efforts = computeBestEfforts(records, 'CYCLING');
    expect(efforts.map((e) => e.key)).toEqual(['5S', '1MIN', '5MIN']);
    const oneMin = efforts.find((e) => e.key === '1MIN')!;
    expect(oneMin.value).toBe(400);
    expect(oneMin.startIdx).toBe(300);
    expect(oneMin.endIdx).toBe(360);
  });

  it('finds the fastest distance windows for runs', () => {
    // 4 m/s, with a 1 km stretch at 5 m/s from 1000 m to 2000 m.
    let d = 0;
    const records = makeRecords(1500, () => {
      const speed = d >= 1000 && d < 2000 ? 5 : 4;
      const r = { speed, distance: d };
      d += speed;
      return r;
    });
    const oneKm = computeBestEfforts(records, 'RUNNING').find((e) => e.key === '1KM')!;
    expect(oneKm.value).toBe(200);
    expect(formatPace(oneKm.paceSecPerKm!)).toBe('3:20');
  });

  it('returns nothing for rides without power', () => {
    expect(
      computeBestEfforts(
        makeRecords(600, () => ({ speed: 8 })),
        'CYCLING',
      ),
    ).toEqual([]);
  });
});

describe('computeIntensityProfile', () => {
  it('splits zones into low / moderate / high and names the distribution', () => {
    const zones = [
      zone('Walk', 60),
      zone('Z1', 1000),
      zone('Z2', 2000),
      zone('Z3', 200),
      zone('Z4', 400),
      zone('Z5', 340),
    ];
    const p = computeIntensityProfile(zones, 'Walk')!;
    expect(p.lowPct + p.moderatePct + p.highPct).toBe(100);
    expect(p.lowPct).toBe(77);
    expect(p.highPct).toBe(19);
    expect(p.model).toBe('polarized');
  });

  it('labels a mostly-easy session as endurance and handles empty input', () => {
    expect(
      computeIntensityProfile([zone('Z1', 900), zone('Z2', 100), zone('Z3', 10)], 'Walk')!.model,
    ).toBe('endurance');
    expect(computeIntensityProfile([], 'Walk')).toBeNull();
  });
});

describe('labels and formatting', () => {
  it('reads load and intensity', () => {
    expect(loadLevel(null)).toBeNull();
    expect(loadLevel(40)).toBe('light');
    expect(loadLevel(85)).toBe('moderate');
    expect(loadLevel(250)).toBe('extreme');
    expect(intensityBand(0.78)).toBe('tempo');
    expect(intensityBand(1.1)).toBe('above');
  });

  it('formats clock times', () => {
    expect(formatClock(85)).toBe('1:25');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});
