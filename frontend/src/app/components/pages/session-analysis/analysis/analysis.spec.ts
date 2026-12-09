import { describe, expect, it } from 'vitest';
import { FitRecord } from '../../../../services/metrics.service';
import {
  bucketColumns,
  buildSessionSeries,
  formatAxisTime,
  formatElapsed,
  formatPaceValue,
  nearestIndex,
  niceTicks,
  smoothSeries,
  timeTicks,
} from './series';
import {
  climbPerKm,
  computeDecouplingAnalysis,
  decouplingLevel,
  normalizedPower,
  terrainProfile,
} from './decoupling';
import { gradeFactor } from './decoupling-stream';
import { categorize, findClimbs } from './climbs';
import {
  computeCadenceDistribution,
  computePowerCurve,
  computeQuadrants,
  computeWPrimeBalance,
} from './power';
import { indexRange, intervalsFromBlocks, intervalsFromZoneBlocks } from './intervals';

function ride(seconds: number, f: (i: number) => Partial<FitRecord>): FitRecord[] {
  return Array.from({ length: seconds }, (_, i) => ({
    timestamp: 1000 + i,
    power: 0,
    heartRate: 0,
    cadence: 0,
    speed: 0,
    distance: i * 8,
    ...f(i),
  }));
}

describe('series', () => {
  it('builds plot columns with pace for running and NaN for missing HR', () => {
    const recs = ride(3, (i) => ({
      speed: i === 0 ? 0 : 4,
      heartRate: i === 1 ? 0 : 150,
      cadence: 85,
    }));
    const s = buildSessionSeries(recs, 'RUNNING');
    expect(s.paceMode).toBe('km');
    expect(Number.isNaN(s.metrics.speed![0])).toBe(true);
    expect(s.metrics.speed![1]).toBe(250);
    expect(Number.isNaN(s.metrics.hr![1])).toBe(true);
    expect(s.metrics.cadence![0]).toBe(170);
    expect(s.metrics.power).toBeUndefined();
    expect(Array.from(s.t)).toEqual([0, 1, 2]);
  });

  it('smooths over a centred time window and keeps gaps', () => {
    const t = Float64Array.from([0, 1, 2, 3, 4]);
    const v = Float32Array.from([0, 10, NaN, 30, 40]);
    const out = smoothSeries(v, t, 3);
    expect(out[1]).toBe(5);
    expect(Number.isNaN(out[2])).toBe(true);
    expect(out[3]).toBe(35);
  });

  it('buckets samples per pixel column and fills sparse columns', () => {
    const x = Float64Array.from([0, 1, 2, 3]);
    const v = Float32Array.from([10, 20, 30, 40]);
    const c = bucketColumns(v, x, 0, 4, 2);
    expect(Array.from(c.mean)).toEqual([15, 35]);
    expect(c.max[1]).toBe(40);
    const sparse = bucketColumns(
      Float32Array.from([0, 100]),
      Float64Array.from([0, 10]),
      0,
      10,
      11,
    );
    expect(sparse.mean[5]).toBeCloseTo(50);
  });

  it('finds the nearest sample and nice ticks', () => {
    const x = Float64Array.from([0, 10, 20]);
    expect(nearestIndex(x, 14)).toBe(1);
    expect(nearestIndex(x, 16)).toBe(2);
    expect(niceTicks(0, 400, 4)).toEqual([0, 100, 200, 300, 400]);
    expect(timeTicks(0, 3600, 600)).toEqual([0, 600, 1200, 1800, 2400, 3000, 3600]);
  });

  it('formats axis and readout values', () => {
    expect(formatAxisTime(5400)).toBe('1h30');
    expect(formatAxisTime(2700)).toBe('45m');
    expect(formatElapsed(3729)).toBe('1:02:09');
    expect(formatPaceValue(299.6)).toBe('5:00');
  });
});

describe('decoupling', () => {
  it('detects a falling power-to-heart-rate ratio', () => {
    const recs = ride(3600, (i) => ({ power: 200, heartRate: 130 + (i / 3600) * 20 }));
    const d = computeDecouplingAnalysis(recs, 'CYCLING')!;
    expect(d.pct).toBeGreaterThan(5);
    expect(d.level).not.toBe('good');
    expect(d.warmupSec).toBe(360);
    expect(d.points.length).toBeGreaterThan(5);
    const first = d.points[0];
    const last = d.points[d.points.length - 1];
    // Output stays flat while heart rate climbs: the gap between the two lines opens up.
    expect(Math.abs(last.outputPct - 100)).toBeLessThan(0.5);
    expect(last.hrPct - last.outputPct).toBeGreaterThan(first.hrPct - first.outputPct + 5);
    expect(d.splitSec).toBeGreaterThan(d.warmupSec);
    expect(d.endSec).toBe(3599);
  });

  it('gives runs their terrain and how hilly they are', () => {
    const recs = ride(3600, (i) => ({
      speed: 3.5,
      distance: i * 3.5,
      heartRate: 150,
      elevation: 100 + 100 * Math.sin(i / 300),
    }));
    const d = computeDecouplingAnalysis(recs, 'RUNNING')!;
    expect(d.terrain.length).toBeGreaterThan(100);
    expect(d.climbPerKm).toBeGreaterThan(15);
    expect(d.baseHr).toBeCloseTo(150);
    expect(d.gradeAdjusted).toBe(true);
    expect(
      computeDecouplingAnalysis(
        ride(3600, () => ({ power: 200, heartRate: 140 })),
        'CYCLING',
      )!.terrain,
    ).toEqual([]);
  });

  it('leaves the cool-down out', () => {
    const recs = ride(4200, (i) => ({ power: i < 3600 ? 200 : 90, heartRate: 140 }));
    const d = computeDecouplingAnalysis(recs, 'CYCLING')!;
    expect(d.cooldownDropSec).toBeGreaterThan(540);
    expect(d.cooldownDropSec).toBeLessThanOrEqual(600);
    expect(d.cooldownSec).toBeGreaterThan(3500);
    expect(Math.abs(d.pct)).toBeLessThan(0.5);
    // A session that ends at pace keeps its whole tail.
    const flat = computeDecouplingAnalysis(
      ride(3600, () => ({ power: 200, heartRate: 140 })),
      'CYCLING',
    )!;
    expect(flat.cooldownSec).toBeNull();
    expect(flat.cooldownDropSec).toBe(0);
  });

  it('is not fooled by heart-rate spikes or stops', () => {
    const recs = ride(3600, (i) => ({
      power: i >= 1800 && i < 2100 ? 0 : 200,
      speed: i >= 1800 && i < 2100 ? 0 : 9,
      // The stop: heart rate falls while standing; plus a sensor spike every 7 minutes.
      heartRate: i >= 1800 && i < 2100 ? 100 : i % 420 === 0 ? 215 : 140,
      distance: Math.min(i, 1800) * 9 + Math.max(0, i - 2100) * 9,
    }));
    const d = computeDecouplingAnalysis(recs, 'CYCLING')!;
    expect(Math.abs(d.pct)).toBeLessThan(0.5);
    expect(d.steadySec).toBeLessThan(3600 - 300 - 300);
    expect(d.first.hr).toBeCloseTo(140, 0);
  });

  it('adjusts a run for the slope, so hills and descents do not read as drift', () => {
    // Same effort and heart rate throughout; the runner slows uphill, speeds up downhill.
    const run = (grade: (i: number) => number) => {
      let dist = 0;
      let alt = 100;
      return ride(3600, (i) => {
        const speed = 3.5 / gradeFactor(grade(i));
        dist += speed;
        alt += speed * grade(i);
        return { speed, distance: dist, elevation: alt, heartRate: 150 };
      });
    };
    const noAltitude = (recs: FitRecord[]) => recs.map((r) => ({ ...r, elevation: undefined }));

    // A climb in the second half: raw speed reads as drift, grade-adjusted speed does not.
    const climb = run((i) => (i >= 2400 && i < 3000 ? 0.06 : 0));
    const raw = computeDecouplingAnalysis(noAltitude(climb), 'RUNNING')!;
    expect(raw.gradeAdjusted).toBe(false);
    expect(raw.pct).toBeGreaterThan(4);
    const graded = computeDecouplingAnalysis(climb, 'RUNNING')!;
    expect(graded.gradeAdjusted).toBe(true);
    expect(Math.abs(graded.pct)).toBeLessThan(2);

    // The climb and the descent back down.
    const loop = run((i) => (i >= 2200 && i < 2700 ? 0.06 : i >= 2700 && i < 3200 ? -0.06 : 0));
    expect(Math.abs(computeDecouplingAnalysis(loop, 'RUNNING')!.pct)).toBeLessThan(2);
  });

  it('flags interval sessions as variable', () => {
    const intervals = ride(3600, (i) => ({ power: i % 600 < 240 ? 320 : 120, heartRate: 150 }));
    expect(computeDecouplingAnalysis(intervals, 'CYCLING')!.variable).toBe(true);
    const steady = ride(3600, () => ({ power: 200, heartRate: 150 }));
    expect(computeDecouplingAnalysis(steady, 'CYCLING')!.variable).toBe(false);
  });

  it('ignores altimeter noise when adding up the climbing', () => {
    const flat = ride(1200, (i) => ({ distance: i * 3, elevation: 50 + (i % 2) * 2 }));
    expect(climbPerKm(flat)).toBe(0);
    expect(climbPerKm(ride(1200, (i) => ({ distance: i * 3 })))).toBeNull();
    expect(
      terrainProfile(
        ride(10, () => ({})),
        1000,
      ),
    ).toEqual([]);
  });

  it('needs 20 minutes of steady data and a power meter on the bike', () => {
    expect(
      computeDecouplingAnalysis(
        ride(900, () => ({ power: 200, heartRate: 140 })),
        'CYCLING',
      ),
    ).toBeNull();
    expect(
      computeDecouplingAnalysis(
        ride(3600, () => ({ heartRate: 140, speed: 8 })),
        'CYCLING',
      ),
    ).toBeNull();
    expect(
      computeDecouplingAnalysis(
        ride(3600, () => ({ heartRate: 140 })),
        'SWIMMING',
      ),
    ).toBeNull();
  });

  it('grades levels and computes NP', () => {
    expect(decouplingLevel(3)).toBe('good');
    expect(decouplingLevel(7)).toBe('moderate');
    expect(decouplingLevel(12)).toBe('high');
    expect(normalizedPower(new Array(120).fill(250))).toBeCloseTo(250);
  });
});

describe('climbs', () => {
  it('bounds a climb by its low point and summit', () => {
    // 10 min flat, 10 min at 6 % (8 m/s → 480 m of rise), then descent.
    const recs = ride(1800, (i) => ({
      elevation: i < 600 ? 100 : i < 1200 ? 100 + (i - 600) * 0.48 : 388 - (i - 1200) * 0.5,
      power: i >= 600 && i < 1200 ? 280 : 150,
    }));
    const climbs = findClimbs(recs, 'CYCLING')!;
    expect(climbs.length).toBe(1);
    const c = climbs[0];
    expect(c.gainM).toBeGreaterThan(270);
    expect(c.gradePct).toBeGreaterThan(5);
    expect(c.gradePct).toBeLessThan(7);
    expect(c.avgPower).toBeGreaterThan(260);
    expect(c.category).toBe('3'); // 4.8 km × 6 % = 28 800
  });

  /** A 3.4 m/s run over a piecewise-linear profile of [km, elevation] points. */
  function run(points: [number, number][]): FitRecord[] {
    const total = points[points.length - 1][0] * 1000;
    const elevAt = (m: number) => {
      const km = m / 1000;
      const k = points.findIndex(([d]) => d >= km);
      if (k <= 0) return points[Math.max(0, k)][1];
      const [d0, e0] = points[k - 1];
      const [d1, e1] = points[k];
      return e0 + ((km - d0) / (d1 - d0)) * (e1 - e0);
    };
    return Array.from({ length: Math.floor(total / 3.4) }, (_, i) => ({
      timestamp: 1000 + i,
      power: 0,
      heartRate: 150,
      cadence: 0,
      speed: 3.4,
      distance: i * 3.4,
      elevation: elevAt(i * 3.4),
    }));
  }

  it('starts a climb at the real low point after a small bump that dips below the valley', () => {
    // Valley at 2.7 km (100 m), 6 m bump, dip to 97 m, then 30 m at 6 %.
    const recs = run([
      [0, 130],
      [2.7, 100],
      [3.3, 106],
      [3.9, 97],
      [4.4, 127],
      [5.5, 90],
    ]);
    const climbs = findClimbs(recs, 'RUNNING')!;
    expect(climbs.length).toBe(1);
    expect(climbs[0].startKm).toBeGreaterThan(3.8);
    expect(climbs[0].gainM).toBeGreaterThan(25);
    expect(climbs[0].gradePct).toBeGreaterThan(5);
  });

  it('ends a climb where a long false flat begins instead of diluting it', () => {
    // 34 m at 4.25 %, then 1.3 km creeping up at 1.2 %, then descent.
    const recs = run([
      [0, 60],
      [0.5, 50],
      [1.3, 84],
      [2.6, 100],
      [4, 60],
    ]);
    const climbs = findClimbs(recs, 'RUNNING')!;
    expect(climbs.length).toBe(1);
    expect(climbs[0].startKm).toBeGreaterThan(0.4);
    expect(climbs[0].distanceM).toBeLessThan(1200);
    expect(climbs[0].gradePct).toBeGreaterThan(3.5);
  });

  it('ignores flat rides and swims', () => {
    expect(
      findClimbs(
        ride(1200, () => ({ elevation: 50 })),
        'CYCLING',
      ),
    ).toEqual([]);
    expect(
      findClimbs(
        ride(1200, () => ({ elevation: 50 })),
        'SWIMMING',
      ),
    ).toBeNull();
    expect(categorize(500, 3)).toBeNull();
  });
});

describe('power analyses', () => {
  it('drains W′ above CP and refills below it', () => {
    const recs = ride(600, (i) => ({ power: i < 120 ? 400 : 100 }));
    const w = computeWPrimeBalance(recs, null, 250, null)!;
    expect(w.cpSource).toBe('ftp');
    expect(w.minJ).toBeLessThan(5000);
    expect(w.matches).toBe(1);
    expect(w.balance[599]).toBeGreaterThan(w.minJ);
    expect(w.secondsAboveCp).toBe(120);
  });

  it('splits pedalling into force/velocity quadrants', () => {
    const recs = ride(200, (i) => ({ power: i < 100 ? 400 : 120, cadence: i < 100 ? 70 : 100 }));
    const q = computeQuadrants(recs, 250)!;
    expect(q.pct[1]).toBe(50); // high force, slow
    expect(q.pct[3]).toBe(50); // low force, fast
    expect(computeQuadrants(recs, null)).toBeNull();
  });

  it('builds a non-increasing power curve that points at its efforts', () => {
    const recs = ride(1200, (i) => ({ power: i >= 600 && i < 660 ? 500 : 200 }));
    const curve = computePowerCurve(recs);
    const oneMin = curve.find((p) => p.sec === 60)!;
    expect(oneMin.watts).toBe(500);
    expect(oneMin.startIdx).toBe(600);
    for (let k = 1; k < curve.length; k++)
      expect(curve[k].watts).toBeLessThanOrEqual(curve[k - 1].watts);
    expect(curve.at(-1)!.sec).toBe(900);
  });

  it('bins cadence and reports coasting separately', () => {
    const recs = ride(400, (i) => ({ cadence: i < 100 ? 0 : 90 }));
    const c = computeCadenceDistribution(recs, 'CYCLING')!;
    expect(c.coastingPct).toBe(25);
    expect(c.avg).toBe(90);
    expect(c.peak.from).toBe(90);
  });
});

describe('intervals', () => {
  it('lays blocks end to end on the record timeline', () => {
    const t = Float64Array.from({ length: 100 }, (_, i) => i);
    const rows = intervalsFromBlocks(
      [
        {
          label: 'Warm',
          durationSeconds: 30,
          targetPower: 0,
          actualPower: 150,
          actualCadence: 0,
          actualHR: 120,
          type: 'WARMUP',
        },
        {
          label: 'Hard',
          durationSeconds: 40,
          targetPower: 300,
          actualPower: 305,
          actualCadence: 95,
          actualHR: 160,
          type: 'INTERVAL',
        },
      ],
      t,
    );
    expect(rows[1].startSec).toBe(30);
    expect([rows[1].startIdx, rows[1].endIdx]).toEqual([30, 69]);
    expect(rows[1].targetPower).toBe(300);
    expect(indexRange(t, 90, 200)).toEqual([90, 99]);
  });

  it('converts auto-segment speed from km/h to m/s', () => {
    const t = Float64Array.from({ length: 10 }, (_, i) => i);
    const [row] = intervalsFromZoneBlocks(
      [
        {
          zoneIndex: 1,
          zoneLabel: 'Z2',
          zoneDescription: 'Endurance',
          color: '#000',
          startIndex: 0,
          endIndex: 9,
          durationSeconds: 9,
          distanceMeters: 0,
          avgPower: 0,
          maxPower: 0,
          avgSpeed: 12,
          maxSpeed: 14,
          avgHR: 150,
          avgCadence: 90,
          avgPercent: 80,
        },
      ],
      t,
    );
    expect(row.speed).toBeCloseTo(12 / 3.6);
  });
});
